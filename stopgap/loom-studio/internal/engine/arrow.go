package engine

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/apache/arrow-go/v18/arrow"
	"github.com/apache/arrow-go/v18/arrow/array"
	"github.com/apache/arrow-go/v18/arrow/decimal128"
	"github.com/apache/arrow-go/v18/arrow/ipc"
	"github.com/apache/arrow-go/v18/arrow/memory"
	duckdb "github.com/duckdb/duckdb-go/v2"
)

// How a DuckDB type arrives in Arrow. These are the types DuckDB itself
// exports (and so what Surfaces UI's TypeScript DuckDB engine sends) for
// scalars. Lists, structs, maps and the other nested types are sent as JSON
// text, and marked as columns that cannot be sorted or filtered.
type columnKind int

const (
	kindBool columnKind = iota
	kindInt
	kindUint
	kindFloat32
	kindFloat64
	kindDecimal
	kindHugeint
	kindText
	kindBinary
	kindDate
	kindTime
	kindTimestamp
	kindInterval
	kindUUID
	kindNull
	kindJSON
)

type columnType struct {
	kind  columnKind
	arrow arrow.DataType
	// scalar is false for nested types, which a view cannot sort or filter.
	scalar bool
}

var decimalType = regexp.MustCompile(`^DECIMAL\((\d+),\s*(\d+)\)$`)

// arrowTypeOf maps a DuckDB type name, as the driver or duckdb_columns() writes it.
func arrowTypeOf(native string) columnType {
	name := strings.ToUpper(strings.TrimSpace(native))
	scalar := func(kind columnKind, t arrow.DataType) columnType {
		return columnType{kind: kind, arrow: t, scalar: true}
	}
	if strings.HasSuffix(name, "]") || strings.HasPrefix(name, "STRUCT") || strings.HasPrefix(name, "MAP") || strings.HasPrefix(name, "UNION") {
		return columnType{kind: kindJSON, arrow: arrow.BinaryTypes.String}
	}
	if m := decimalType.FindStringSubmatch(name); m != nil {
		precision, _ := strconv.Atoi(m[1])
		scale, _ := strconv.Atoi(m[2])
		return scalar(kindDecimal, &arrow.Decimal128Type{Precision: int32(precision), Scale: int32(scale)})
	}
	if strings.HasPrefix(name, "ENUM") {
		return scalar(kindText, arrow.BinaryTypes.String)
	}
	switch name {
	case "BOOLEAN", "BOOL":
		return scalar(kindBool, arrow.FixedWidthTypes.Boolean)
	case "TINYINT":
		return scalar(kindInt, arrow.PrimitiveTypes.Int8)
	case "SMALLINT":
		return scalar(kindInt, arrow.PrimitiveTypes.Int16)
	case "INTEGER", "INT":
		return scalar(kindInt, arrow.PrimitiveTypes.Int32)
	case "BIGINT":
		return scalar(kindInt, arrow.PrimitiveTypes.Int64)
	case "UTINYINT":
		return scalar(kindUint, arrow.PrimitiveTypes.Uint8)
	case "USMALLINT":
		return scalar(kindUint, arrow.PrimitiveTypes.Uint16)
	case "UINTEGER":
		return scalar(kindUint, arrow.PrimitiveTypes.Uint32)
	case "UBIGINT":
		return scalar(kindUint, arrow.PrimitiveTypes.Uint64)
	case "HUGEINT":
		return scalar(kindHugeint, &arrow.Decimal128Type{Precision: 38, Scale: 0})
	case "FLOAT", "REAL":
		return scalar(kindFloat32, arrow.PrimitiveTypes.Float32)
	case "DOUBLE":
		return scalar(kindFloat64, arrow.PrimitiveTypes.Float64)
	case "VARCHAR", "TEXT", "STRING", "CHAR", "BPCHAR":
		return scalar(kindText, arrow.BinaryTypes.String)
	case "BLOB", "BYTEA":
		return scalar(kindBinary, arrow.BinaryTypes.Binary)
	case "DATE":
		return scalar(kindDate, arrow.FixedWidthTypes.Date32)
	case "TIME":
		return scalar(kindTime, arrow.FixedWidthTypes.Time64us)
	case "TIMESTAMP", "DATETIME":
		return scalar(kindTimestamp, &arrow.TimestampType{Unit: arrow.Microsecond})
	case "TIMESTAMP_S":
		return scalar(kindTimestamp, &arrow.TimestampType{Unit: arrow.Second})
	case "TIMESTAMP_MS":
		return scalar(kindTimestamp, &arrow.TimestampType{Unit: arrow.Millisecond})
	case "TIMESTAMP_NS":
		return scalar(kindTimestamp, &arrow.TimestampType{Unit: arrow.Nanosecond})
	case "TIMESTAMPTZ", "TIMESTAMP WITH TIME ZONE":
		return scalar(kindTimestamp, &arrow.TimestampType{Unit: arrow.Microsecond, TimeZone: "UTC"})
	case "INTERVAL":
		return scalar(kindInterval, arrow.FixedWidthTypes.MonthDayNanoInterval)
	case "UUID":
		return scalar(kindUUID, arrow.BinaryTypes.String)
	case "SQLNULL", "NULL", `"NULL"`:
		return scalar(kindNull, arrow.Null)
	case "JSON":
		return scalar(kindJSON, arrow.BinaryTypes.String)
	}
	// UHUGEINT, BIT, TIMETZ, VARIANT and anything newer: as text.
	return scalar(kindJSON, arrow.BinaryTypes.String)
}

func toInt64(value any) (int64, bool) {
	v := reflect.ValueOf(value)
	switch v.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return v.Int(), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return int64(v.Uint()), true
	case reflect.Float32, reflect.Float64:
		return int64(v.Float()), true
	}
	if b, ok := value.(*big.Int); ok && b.IsInt64() {
		return b.Int64(), true
	}
	return 0, false
}

func toFloat64(value any) (float64, bool) {
	v := reflect.ValueOf(value)
	switch v.Kind() {
	case reflect.Float32, reflect.Float64:
		return v.Float(), true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return float64(v.Int()), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return float64(v.Uint()), true
	}
	if d, ok := value.(duckdb.Decimal); ok {
		return d.Float64(), true
	}
	return 0, false
}

// decimalText writes a decimal with every digit of its scale, as the database shows it.
func decimalText(d duckdb.Decimal) string {
	if d.Value == nil {
		return "0"
	}
	digits := new(big.Int).Abs(d.Value).String()
	scale := int(d.Scale)
	if scale > 0 {
		if len(digits) <= scale {
			digits = strings.Repeat("0", scale-len(digits)+1) + digits
		}
		digits = digits[:len(digits)-scale] + "." + digits[len(digits)-scale:]
	}
	if d.Value.Sign() < 0 {
		return "-" + digits
	}
	return digits
}

func uuidText(raw []byte) string {
	if len(raw) != 16 {
		return hex.EncodeToString(raw)
	}
	h := hex.EncodeToString(raw)
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32]
}

const (
	maxSafeInteger = 1<<53 - 1
	isoDate        = "2006-01-02"
	isoTime        = "15:04:05.999999"
	isoTimestamp   = "2006-01-02T15:04:05.999999999Z07:00"
)

// jsonSafe turns a value the driver scanned into one that encodes as JSON
// without losing anything: times as ISO 8601 text, decimals and integers past
// 2^53 as text, bytes as base64 (a UUID as its usual text).
func jsonSafe(value any, kind columnKind) any {
	switch v := value.(type) {
	case nil:
		return nil
	case bool, string:
		return v
	case int64:
		if v > maxSafeInteger || v < -maxSafeInteger {
			return strconv.FormatInt(v, 10)
		}
		return v
	case uint64:
		if v > maxSafeInteger {
			return strconv.FormatUint(v, 10)
		}
		return v
	case int, int8, int16, int32, uint, uint8, uint16, uint32:
		return v
	case float32:
		return jsonSafe(float64(v), kind)
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return strconv.FormatFloat(v, 'g', -1, 64)
		}
		return v
	case *big.Int:
		return v.String()
	case duckdb.Decimal:
		return decimalText(v)
	case time.Time:
		switch kind {
		case kindDate:
			return v.UTC().Format(isoDate)
		case kindTime:
			return v.Format(isoTime)
		}
		return v.UTC().Format(isoTimestamp)
	case []byte:
		if kind == kindUUID {
			return uuidText(v)
		}
		return base64.StdEncoding.EncodeToString(v)
	case duckdb.Interval:
		return map[string]any{"months": v.Months, "days": v.Days, "micros": jsonSafe(v.Micros, kindInt)}
	case []any:
		out := make([]any, len(v))
		for i, item := range v {
			out[i] = jsonSafe(item, kindJSON)
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(v))
		for key, item := range v {
			out[key] = jsonSafe(item, kindJSON)
		}
		return out
	case duckdb.OrderedMap:
		keys, values := v.Keys(), v.Values()
		out := make(map[string]any, len(keys))
		for i, key := range keys {
			out[fmt.Sprint(jsonSafe(key, kindJSON))] = jsonSafe(values[i], kindJSON)
		}
		return out
	case duckdb.Map:
		out := make(map[string]any, len(v))
		for key, item := range v {
			out[fmt.Sprint(jsonSafe(key, kindJSON))] = jsonSafe(item, kindJSON)
		}
		return out
	case duckdb.Union:
		return jsonSafe(v.Value, kindJSON)
	case fmt.Stringer:
		return v.String()
	}
	return fmt.Sprint(value)
}

// jsonText is a nested or unusual value as text: JSON for lists and structs, the plain text otherwise.
func jsonText(value any) string {
	safe := jsonSafe(value, kindJSON)
	if text, ok := safe.(string); ok {
		return text
	}
	out, err := json.Marshal(safe)
	if err != nil {
		return fmt.Sprint(safe)
	}
	return string(out)
}

// appendValue adds one scanned value to a column's builder.
func appendValue(builder array.Builder, column columnType, value any) error {
	if value == nil {
		builder.AppendNull()
		return nil
	}
	mismatch := func() error {
		return fmt.Errorf("a %s column held a value of type %T", column.arrow, value)
	}
	switch b := builder.(type) {
	case *array.NullBuilder:
		b.AppendNull()
	case *array.BooleanBuilder:
		v, ok := value.(bool)
		if !ok {
			return mismatch()
		}
		b.Append(v)
	case *array.Int8Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(int8(v))
	case *array.Int16Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(int16(v))
	case *array.Int32Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(int32(v))
	case *array.Int64Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(v)
	case *array.Uint8Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(uint8(v))
	case *array.Uint16Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(uint16(v))
	case *array.Uint32Builder:
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(uint32(v))
	case *array.Uint64Builder:
		if u, ok := value.(uint64); ok {
			b.Append(u)
			break
		}
		v, ok := toInt64(value)
		if !ok {
			return mismatch()
		}
		b.Append(uint64(v))
	case *array.Float32Builder:
		v, ok := toFloat64(value)
		if !ok {
			return mismatch()
		}
		b.Append(float32(v))
	case *array.Float64Builder:
		v, ok := toFloat64(value)
		if !ok {
			return mismatch()
		}
		b.Append(v)
	case *array.Decimal128Builder:
		switch v := value.(type) {
		case duckdb.Decimal:
			b.Append(decimal128.FromBigInt(v.Value))
		case *big.Int:
			b.Append(decimal128.FromBigInt(v))
		default:
			n, ok := toInt64(value)
			if !ok {
				return mismatch()
			}
			b.Append(decimal128.FromI64(n))
		}
	case *array.StringBuilder:
		switch v := value.(type) {
		case string:
			b.Append(v)
		case []byte:
			if column.kind == kindUUID {
				b.Append(uuidText(v))
			} else {
				b.Append(jsonText(v))
			}
		default:
			b.Append(jsonText(value))
		}
	case *array.BinaryBuilder:
		switch v := value.(type) {
		case []byte:
			b.Append(v)
		case string:
			b.Append([]byte(v))
		default:
			return mismatch()
		}
	case *array.Date32Builder:
		v, ok := value.(time.Time)
		if !ok {
			return mismatch()
		}
		b.Append(arrow.Date32(floorDiv(v.Unix(), 86400)))
	case *array.Time64Builder:
		v, ok := value.(time.Time)
		if !ok {
			return mismatch()
		}
		micros := int64(v.Hour())*3_600_000_000 + int64(v.Minute())*60_000_000 + int64(v.Second())*1_000_000 + int64(v.Nanosecond())/1000
		b.Append(arrow.Time64(micros))
	case *array.TimestampBuilder:
		v, ok := value.(time.Time)
		if !ok {
			return mismatch()
		}
		switch column.arrow.(*arrow.TimestampType).Unit {
		case arrow.Second:
			b.Append(arrow.Timestamp(v.Unix()))
		case arrow.Millisecond:
			b.Append(arrow.Timestamp(v.UnixMilli()))
		case arrow.Nanosecond:
			b.Append(arrow.Timestamp(v.UnixNano()))
		default:
			b.Append(arrow.Timestamp(v.UnixMicro()))
		}
	case *array.MonthDayNanoIntervalBuilder:
		v, ok := value.(duckdb.Interval)
		if !ok {
			return mismatch()
		}
		b.Append(arrow.MonthDayNanoInterval{Months: v.Months, Days: v.Days, Nanoseconds: v.Micros * 1000})
	default:
		return mismatch()
	}
	return nil
}

func floorDiv(a, b int64) int64 {
	q := a / b
	if (a%b != 0) && ((a < 0) != (b < 0)) {
		q--
	}
	return q
}

// ---- Arrow IPC framing, as ExecuteResponse carries it ----
//
// ResultHeader.arrow_schema is the schema message and each
// ResultBatch.arrow_batch one record batch message. Joined in order, with the
// end-of-stream marker after them, they are a standard Arrow IPC stream.

const endOfStreamLength = 8

var errNotIPC = errors.New("the Arrow writer did not produce an IPC stream")

// schemaLength is the length of the leading schema message of an IPC stream.
func schemaLength(stream []byte) (int, error) {
	if len(stream) < 8 || binary.LittleEndian.Uint32(stream[0:4]) != 0xffffffff {
		return 0, errNotIPC
	}
	return 8 + int(int32(binary.LittleEndian.Uint32(stream[4:8]))), nil
}

// encodeSchema is the encapsulated schema message for a result.
func encodeSchema(schema *arrow.Schema) ([]byte, error) {
	var buffer bytes.Buffer
	writer := ipc.NewWriter(&buffer, ipc.WithSchema(schema))
	if err := writer.Close(); err != nil {
		return nil, err
	}
	stream := buffer.Bytes()
	at, err := schemaLength(stream)
	if err != nil || at > len(stream) {
		return nil, errNotIPC
	}
	return stream[:at], nil
}

// encodeBatch is the encapsulated record batch message for one batch.
func encodeBatch(batch arrow.RecordBatch) ([]byte, error) {
	var buffer bytes.Buffer
	writer := ipc.NewWriter(&buffer, ipc.WithSchema(batch.Schema()))
	if err := writer.Write(batch); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, err
	}
	stream := buffer.Bytes()
	at, err := schemaLength(stream)
	if err != nil || at > len(stream)-endOfStreamLength {
		return nil, errNotIPC
	}
	return stream[at : len(stream)-endOfStreamLength], nil
}

// resultShape is the Arrow schema of a result and how each column is filled.
type resultShape struct {
	schema  *arrow.Schema
	columns []columnType
	natives []string
}

func shapeOf(names, natives []string) *resultShape {
	fields := make([]arrow.Field, len(names))
	columns := make([]columnType, len(names))
	for i, name := range names {
		columns[i] = arrowTypeOf(natives[i])
		fields[i] = arrow.Field{Name: name, Type: columns[i].arrow, Nullable: true}
	}
	return &resultShape{schema: arrow.NewSchema(fields, nil), columns: columns, natives: natives}
}

func (s *resultShape) builder() *array.RecordBuilder {
	return array.NewRecordBuilder(memory.DefaultAllocator, s.schema)
}

func (s *resultShape) appendRow(builder *array.RecordBuilder, values []any) error {
	for i, value := range values {
		if err := appendValue(builder.Field(i), s.columns[i], value); err != nil {
			return err
		}
	}
	return nil
}
