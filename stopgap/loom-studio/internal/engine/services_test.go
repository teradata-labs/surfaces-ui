package engine

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"github.com/apache/arrow-go/v18/arrow"
	"github.com/apache/arrow-go/v18/arrow/array"
	"github.com/apache/arrow-go/v18/arrow/ipc"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
	"github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1/surfacesv1connect"
)

type clients struct {
	query   surfacesv1connect.QueryServiceClient
	catalog surfacesv1connect.CatalogServiceClient
	source  surfacesv1connect.SourceServiceClient
}

func serve(t *testing.T, db *DB) clients {
	t.Helper()
	mux := http.NewServeMux()
	for _, mount := range db.Handlers() {
		mux.Handle(mount.Path, mount.Handler)
	}
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return clients{
		query:   surfacesv1connect.NewQueryServiceClient(server.Client(), server.URL),
		catalog: surfacesv1connect.NewCatalogServiceClient(server.Client(), server.URL),
		source:  surfacesv1connect.NewSourceServiceClient(server.Client(), server.URL),
	}
}

type answer struct {
	header  *surfacesv1.ResultHeader
	footer  *surfacesv1.ResultFooter
	order   []string
	batches []uint64
	schema  *arrow.Schema
	// rows holds each value as text, by column, in order.
	rows [][]string
}

var endOfStream = []byte{255, 255, 255, 255, 0, 0, 0, 0}

// execute runs a view and reads the stream the way the browser does: the schema
// message, then every batch message, then the end marker, as one Arrow IPC stream.
func execute(t *testing.T, c clients, request *surfacesv1.ExecuteRequest) (*answer, error) {
	t.Helper()
	stream, err := c.query.Execute(context.Background(), connect.NewRequest(request))
	if err != nil {
		return nil, err
	}
	defer stream.Close()
	out := &answer{}
	var joined bytes.Buffer
	for stream.Receive() {
		switch part := stream.Msg().GetPart().(type) {
		case *surfacesv1.ExecuteResponse_Header:
			out.order = append(out.order, "header")
			out.header = part.Header
			joined.Write(part.Header.GetArrowSchema())
		case *surfacesv1.ExecuteResponse_Batch:
			out.order = append(out.order, "batch")
			out.batches = append(out.batches, part.Batch.GetRowCount())
			joined.Write(part.Batch.GetArrowBatch())
		case *surfacesv1.ExecuteResponse_Footer:
			out.order = append(out.order, "footer")
			out.footer = part.Footer
		}
	}
	if err := stream.Err(); err != nil {
		return out, err
	}
	joined.Write(endOfStream)
	reader, err := ipc.NewReader(&joined)
	if err != nil {
		t.Fatalf("the stream is not Arrow IPC: %v", err)
	}
	defer reader.Release()
	out.schema = reader.Schema()
	batch := 0
	for reader.Next() {
		record := reader.RecordBatch()
		if uint64(record.NumRows()) != out.batches[batch] {
			t.Errorf("batch %d holds %d rows but says %d", batch, record.NumRows(), out.batches[batch])
		}
		batch++
		for r := 0; r < int(record.NumRows()); r++ {
			row := make([]string, record.NumCols())
			for c := 0; c < int(record.NumCols()); c++ {
				column := record.Column(c)
				if column.IsNull(r) {
					row[c] = "NULL"
				} else {
					row[c] = column.ValueStr(r)
				}
			}
			out.rows = append(out.rows, row)
		}
	}
	if err := reader.Err(); err != nil {
		t.Fatalf("reading the Arrow stream: %v", err)
	}
	if batch != len(out.batches) {
		t.Errorf("the stream decoded to %d batches, %d were sent", batch, len(out.batches))
	}
	return out, nil
}

func column(a *answer, index int) string {
	var values []string
	for _, row := range a.rows {
		values = append(values, row[index])
	}
	return strings.Join(values, ",")
}

// detailOf reads the QueryErrorDetail the way @surfaces-ui/client-connect does.
func detailOf(t *testing.T, err error) (connect.Code, *surfacesv1.QueryErrorDetail) {
	t.Helper()
	var failure *connect.Error
	if !errors.As(err, &failure) {
		t.Fatalf("got %v, want a Connect error", err)
	}
	for _, detail := range failure.Details() {
		value, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}
		if found, ok := value.(*surfacesv1.QueryErrorDetail); ok {
			return failure.Code(), found
		}
	}
	return failure.Code(), nil
}

func served(t *testing.T) (*DB, clients) {
	db := openTest(t)
	mustChange(t, db, `CREATE TABLE sales (id INTEGER PRIMARY KEY, region VARCHAR, amount DECIMAL(10,2), qty INTEGER, sold_at TIMESTAMP, day DATE, note VARCHAR);
		INSERT INTO sales VALUES
			(1, 'north', 10.50, 1, TIMESTAMP '2024-01-01 09:15:00', DATE '2024-01-01', 'first'),
			(2, 'north', 20.00, 2, TIMESTAMP '2024-01-03 10:45:00', DATE '2024-01-03', NULL),
			(3, 'south', 5.25, NULL, TIMESTAMP '2024-01-08 23:59:59', DATE '2024-01-08', '100%_done'),
			(4, 'south', 7.75, 4, TIMESTAMP '2024-02-14 00:00:00', DATE '2024-02-14', 'x'),
			(5, NULL, -3.00, 5, TIMESTAMP '2024-04-01 12:00:00', DATE '2024-04-01', 'O''Brien')`)
	return db, serve(t, db)
}

func TestExecuteStream(t *testing.T) {
	_, c := served(t)
	got, err := execute(t, c, &surfacesv1.ExecuteRequest{SourceId: "app", QueryId: "q1", BatchRows: 2, Query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales ORDER BY id"}})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(got.order, ",") != "header,batch,batch,batch,footer" {
		t.Errorf("stream order %v", got.order)
	}
	if fmt.Sprint(got.batches) != "[2 2 1]" || got.footer.GetTotalRowsReturned() != 5 || got.footer.GetTruncated() || got.footer.GetNextCursor() != "" {
		t.Errorf("batches %v, footer %v", got.batches, got.footer)
	}
	if got.header.GetQueryId() != "q1" || got.header.GetRewriteMode() != surfacesv1.RewriteMode_REWRITE_MODE_NONE || got.header.GetExecutedSql() != "SELECT * FROM sales ORDER BY id" {
		t.Errorf("header %v", got.header)
	}
	var types, natives []string
	for i, field := range got.schema.Fields() {
		types = append(types, field.Name+" "+field.Type.String())
		column := got.header.GetColumns()[i]
		if column.GetName() != field.Name || !column.GetSortable() || !column.GetFilterable() {
			t.Errorf("header column %d is %v, the schema has %s", i, column, field.Name)
		}
		natives = append(natives, column.GetNativeType())
	}
	if want := "id int32, region utf8, amount decimal(10, 2), qty int32, sold_at timestamp[us], day date32, note utf8"; strings.Join(types, ", ") != want {
		t.Errorf("Arrow types\n got: %s\nwant: %s", strings.Join(types, ", "), want)
	}
	if want := "INTEGER,VARCHAR,DECIMAL(10,2),INTEGER,TIMESTAMP,DATE,VARCHAR"; strings.Join(natives, ",") != want {
		t.Errorf("native types %s, want %s", strings.Join(natives, ","), want)
	}
	if want := "[1 north 10.5 1 2024-01-01T09:15:00 2024-01-01 first]"; fmt.Sprint(got.rows[0]) != want {
		t.Errorf("first row %v, want %s", got.rows[0], want)
	}
	if got.rows[2][3] != "NULL" || got.rows[4][1] != "NULL" || got.rows[4][2] != "-3" {
		t.Errorf("nulls and negatives: %v %v", got.rows[2], got.rows[4])
	}

	// No rows: still a header with every column, and a footer.
	empty, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales WHERE id < 0"}})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(empty.order, ",") != "header,footer" || len(empty.schema.Fields()) != 7 || empty.footer.GetTotalRowsReturned() != 0 {
		t.Errorf("empty result: %v, %d fields", empty.order, len(empty.schema.Fields()))
	}
}

func TestExecuteArrowTypes(t *testing.T) {
	_, c := served(t)
	got, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: `SELECT 1::TINYINT AS a, 1::SMALLINT AS b, 1::BIGINT AS c, 1::HUGEINT AS d, 1.5::FLOAT AS e, 1.5::DOUBLE AS f,
		true AS g, 'ab'::BLOB AS h, TIME '10:11:12' AS i, TIMESTAMPTZ '2024-01-05 10:11:12+02' AS j, INTERVAL 3 DAY AS k, NULL AS l, 1::UBIGINT AS m,
		SUM(qty) AS n, AVG(qty) AS o, COUNT(*) AS p, [1, 2] AS q, {'a': 1} AS r, TIMESTAMP_S '2024-01-05 10:11:12' AS s, DATE '1969-12-31' AS t, 'a'::ENUM('a', 'b') AS u FROM sales`}})
	if err != nil {
		t.Fatal(err)
	}
	var types []string
	for _, field := range got.schema.Fields() {
		types = append(types, field.Type.String())
	}
	want := "int8,int16,int64,decimal(38, 0),float32,float64,bool,binary,time64[us],timestamp[us, tz=UTC],month_day_nano_interval,null,uint64,decimal(38, 0),float64,int64,utf8,utf8,timestamp[s],date32,utf8"
	if strings.Join(types, ",") != want {
		t.Errorf("Arrow types\n got: %s\nwant: %s", strings.Join(types, ","), want)
	}
	row := got.rows[0]
	if row[9] != "2024-01-05T08:11:12Z" || row[13] != "12" || row[14] != "3" || row[15] != "5" || row[16] != "[1,2]" || row[17] != `{"a":1}` || row[19] != "1969-12-31" || row[20] != "a" {
		t.Errorf("values %v", row)
	}
	// Nested values arrive as text, so a view cannot sort or filter on them.
	for i, column := range got.header.GetColumns() {
		nested := i == 16 || i == 17
		if column.GetSortable() == nested || column.GetFilterable() == nested {
			t.Errorf("column %s: sortable %v, filterable %v", column.GetName(), column.GetSortable(), column.GetFilterable())
		}
	}
}

// Every part of a view runs in the engine: the rows that come back are the engine's answer.
func TestExecuteViews(t *testing.T) {
	_, c := served(t)
	base := "SELECT * FROM sales"
	desc := surfacesv1.SortDirection_SORT_DIRECTION_DESC
	byID := []*surfacesv1.Sort{{Column: "id"}}
	countAll := agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "", "n")
	tv := func(s string) *surfacesv1.Value {
		return &surfacesv1.Value{Kind: &surfacesv1.Value_TemporalValue{TemporalValue: s}}
	}
	dec := func(s string) *surfacesv1.Value {
		return &surfacesv1.Value{Kind: &surfacesv1.Value_DecimalValue{DecimalValue: s}}
	}
	tests := []struct {
		name  string
		query *surfacesv1.ViewQuery
		// index of the column to read, and its values in order
		index int
		want  string
	}{
		{"EQ", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("north"))}, Sorts: byID}, 0, "1,2"},
		{"NEQ never keeps a null", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_NEQ, sv("north"))}, Sorts: byID}, 0, "3,4"},
		{"LT with a decimal", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("amount", surfacesv1.FilterOperator_FILTER_OPERATOR_LT, dec("7.75"))}, Sorts: byID}, 0, "3,5"},
		{"LTE", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("qty", surfacesv1.FilterOperator_FILTER_OPERATOR_LTE, iv(2))}, Sorts: byID}, 0, "1,2"},
		{"GT with a double", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("amount", surfacesv1.FilterOperator_FILTER_OPERATOR_GT, dv(7.75))}, Sorts: byID}, 0, "1,2"},
		{"GTE on a date", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("day", surfacesv1.FilterOperator_FILTER_OPERATOR_GTE, tv("2024-01-08"))}, Sorts: byID}, 0, "3,4,5"},
		{"IN", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("id", surfacesv1.FilterOperator_FILTER_OPERATOR_IN, iv(1), iv(5), iv(9))}, Sorts: byID}, 0, "1,5"},
		{"NOT_IN never keeps a null", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_NOT_IN, sv("north"), sv("east"))}, Sorts: byID}, 0, "3,4"},
		{"BETWEEN on a timestamp", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("sold_at", surfacesv1.FilterOperator_FILTER_OPERATOR_BETWEEN, tv("2024-01-03T00:00:00"), tv("2024-02-14T00:00:00"))}, Sorts: byID}, 0, "2,3,4"},
		{"CONTAINS treats wildcards as text", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("note", surfacesv1.FilterOperator_FILTER_OPERATOR_CONTAINS, sv("%_D"))}, Sorts: byID}, 0, "3"},
		{"STARTS_WITH ignores case", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("note", surfacesv1.FilterOperator_FILTER_OPERATOR_STARTS_WITH, sv("FIR"))}, Sorts: byID}, 0, "1"},
		{"ENDS_WITH with a quote", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("note", surfacesv1.FilterOperator_FILTER_OPERATOR_ENDS_WITH, sv("'brien"))}, Sorts: byID}, 0, "5"},
		{"IS_NULL", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("qty", surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NULL)}}, 0, "3"},
		{"IS_NOT_NULL and another", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("qty", surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NOT_NULL), filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("south"))}}, 0, "4"},
		{"a value that is SQL is compared as text", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("note", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x' OR '1'='1"))}}, 0, ""},
		{"sort descending, nulls first", &surfacesv1.ViewQuery{Sorts: []*surfacesv1.Sort{{Column: "qty", Direction: desc, Nulls: surfacesv1.NullOrder_NULL_ORDER_FIRST}}}, 0, "3,5,4,2,1"},
		{"sort ascending, nulls last", &surfacesv1.ViewQuery{Sorts: []*surfacesv1.Sort{{Column: "region", Nulls: surfacesv1.NullOrder_NULL_ORDER_LAST}, {Column: "amount", Direction: desc}}}, 0, "2,1,4,3,5"},
		{"columns", &surfacesv1.ViewQuery{Columns: []string{"note", "id"}, Sorts: byID, Page: &surfacesv1.Paging{Limit: 2, Offset: 2}}, 1, "3,4"},
		{"group by with a null group", &surfacesv1.ViewQuery{GroupBy: []string{"region"}, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "amount", "total")}, Sorts: []*surfacesv1.Sort{{Column: "total", Direction: desc}}}, 1, "30.5,13,-3"},
		{"count of rows and of values", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{countAll, agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "qty", "filled")}}, 1, "4"},
		{"count distinct", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT_DISTINCT, "region", "d")}}, 0, "2"},
		{"approximate count distinct", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_APPROX_COUNT_DISTINCT, "region", "d")}}, 0, "2"},
		{"average, minimum and maximum", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_AVG, "qty", "a"), agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MIN, "qty", "lo"), agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MAX, "qty", "hi")}}, 0, "3"},
		{"median", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_MEDIAN, "qty", "m")}}, 0, "3"},
		{"standard deviation of a sample", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("id", surfacesv1.FilterOperator_FILTER_OPERATOR_IN, iv(1), iv(2))}, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_VARIANCE, "qty", "v")}}, 0, "0.5"},
		{"percentile", &surfacesv1.ViewQuery{Aggregates: []*surfacesv1.Aggregate{{Function: surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_PERCENTILE, Column: "qty", Alias: "p", Percentile: 1}}}, 0, "5"},
		{"month buckets", &surfacesv1.ViewQuery{Buckets: []*surfacesv1.Bucket{{Column: "sold_at", Alias: "month", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_MONTH}}}, Aggregates: []*surfacesv1.Aggregate{countAll}, Sorts: []*surfacesv1.Sort{{Column: "month"}}}, 1, "3,1,1"},
		{"weeks start on Monday", &surfacesv1.ViewQuery{Buckets: []*surfacesv1.Bucket{{Column: "day", Alias: "week", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_WEEK}}}, Aggregates: []*surfacesv1.Aggregate{countAll}, Sorts: []*surfacesv1.Sort{{Column: "week"}}}, 0, "2024-01-01T00:00:00,2024-01-08T00:00:00,2024-02-12T00:00:00,2024-04-01T00:00:00"},
		{"quarter and year buckets", &surfacesv1.ViewQuery{Buckets: []*surfacesv1.Bucket{{Column: "day", Alias: "q", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_QUARTER}}, {Column: "day", Alias: "y", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_YEAR}}}, Aggregates: []*surfacesv1.Aggregate{countAll}, Sorts: []*surfacesv1.Sort{{Column: "q"}}}, 0, "2024-01-01T00:00:00,2024-04-01T00:00:00"},
		{"hour buckets", &surfacesv1.ViewQuery{Filters: []*surfacesv1.Filter{filter("id", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, iv(3))}, Buckets: []*surfacesv1.Bucket{{Column: "sold_at", Alias: "h", By: &surfacesv1.Bucket_Grain{Grain: surfacesv1.TimeGrain_TIME_GRAIN_HOUR}}}, Aggregates: []*surfacesv1.Aggregate{countAll}}, 0, "2024-01-08T23:00:00"},
		{"numeric bins put a negative value in the bin below zero", &surfacesv1.ViewQuery{Buckets: []*surfacesv1.Bucket{{Column: "amount", Alias: "bin", By: &surfacesv1.Bucket_BinWidth{BinWidth: 10}}}, Aggregates: []*surfacesv1.Aggregate{countAll}, Sorts: []*surfacesv1.Sort{{Column: "bin"}}}, 0, "-10,0,10,20"},
		{"a derived measure, and a division by zero is null", &surfacesv1.ViewQuery{GroupBy: []string{"region"}, Aggregates: []*surfacesv1.Aggregate{agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_SUM, "qty", "units"), agg(surfacesv1.AggregateFunction_AGGREGATE_FUNCTION_COUNT, "note", "notes")},
			Derived: []*surfacesv1.DerivedMeasure{{Alias: "per_note", Expression: "units / (notes - 1)"}}, Sorts: []*surfacesv1.Sort{{Column: "region", Nulls: surfacesv1.NullOrder_NULL_ORDER_LAST}}}, 3, "NULL,4,NULL"},
		{"a sample keeps at most its rows", &surfacesv1.ViewQuery{Sample: &surfacesv1.Sample{Rows: 2}, Aggregates: nil, Columns: []string{"region"}, Filters: []*surfacesv1.Filter{filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("north"))}}, 0, "north,north"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.query.BaseSql = base
			got, err := execute(t, c, &surfacesv1.ExecuteRequest{SourceId: "app", Query: tt.query})
			if err != nil {
				t.Fatalf("execute: %v", err)
			}
			if values := column(got, tt.index); values != tt.want {
				t.Errorf("got %s, want %s\nsql: %s", values, tt.want, got.header.GetExecutedSql())
			}
			if got.header.GetRewriteMode() != surfacesv1.RewriteMode_REWRITE_MODE_PARSED {
				t.Errorf("rewrite mode %v", got.header.GetRewriteMode())
			}
		})
	}
}

func TestExecuteParametersAndPaging(t *testing.T) {
	_, c := served(t)
	// Positional parameters of the base query, in both spellings, with a filter after them.
	for _, sql := range []string{"SELECT * FROM sales WHERE qty >= ? AND region = ?", "SELECT * FROM sales WHERE region = $2 AND qty >= $1"} {
		got, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: sql, Parameters: []*surfacesv1.Value{iv(2), sv("north' OR '1'='1")},
			Filters: []*surfacesv1.Filter{filter("id", surfacesv1.FilterOperator_FILTER_OPERATOR_GT, iv(0))}}})
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
		if len(got.rows) != 0 {
			t.Errorf("%s: a parameter was read as SQL: %v", sql, got.rows)
		}
	}
	got, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales WHERE region = $1 AND qty >= $2", Parameters: []*surfacesv1.Value{sv("north"), iv(2)},
		Sorts: []*surfacesv1.Sort{{Column: "id"}}, Filters: []*surfacesv1.Filter{filter("id", surfacesv1.FilterOperator_FILTER_OPERATOR_GT, iv(0))}}})
	if err != nil || column(got, 0) != "2" {
		t.Errorf("numbered parameters: %v, %v", got, err)
	}

	// Paging by cursor: each footer says where the next page starts, until there is none.
	query := &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Sorts: []*surfacesv1.Sort{{Column: "id"}}, Page: &surfacesv1.Paging{Limit: 2}}
	var seen []string
	for page := 0; page < 5; page++ {
		got, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: query})
		if err != nil {
			t.Fatal(err)
		}
		if len(got.rows) > 2 || got.footer.GetTotalRowsReturned() != uint64(len(got.rows)) {
			t.Errorf("page %d holds %d rows, footer says %d", page, len(got.rows), got.footer.GetTotalRowsReturned())
		}
		if strings.Contains(got.header.GetExecutedSql(), "LIMIT 3") || !strings.Contains(got.header.GetExecutedSql(), "LIMIT 2") {
			t.Errorf("executed SQL shows the peeked row: %s", got.header.GetExecutedSql())
		}
		seen = append(seen, column(got, 0))
		if got.footer.GetNextCursor() == "" {
			break
		}
		query.Page = &surfacesv1.Paging{Limit: 2, Cursor: got.footer.GetNextCursor(), Offset: 999}
	}
	if strings.Join(seen, "|") != "1,2|3,4|5" {
		t.Errorf("pages by cursor: %v", seen)
	}
	unsorted, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Page: &surfacesv1.Paging{Limit: 2}}})
	if err != nil || len(unsorted.header.GetNotices()) != 1 || unsorted.header.GetNotices()[0].GetCode() != "UNSTABLE_PAGE_ORDER" || unsorted.header.GetNotices()[0].GetSeverity() != surfacesv1.NoticeSeverity_NOTICE_SEVERITY_WARNING {
		t.Errorf("a page without a sort: %v, %v", unsorted, err)
	}
}

func TestExecuteMissingFilterColumn(t *testing.T) {
	_, c := served(t)
	got, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT region, SUM(amount) AS total FROM sales GROUP BY region",
		Filters: []*surfacesv1.Filter{filter("site", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("x")), filter("region", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("south"))}}})
	if err != nil {
		t.Fatal(err)
	}
	if column(got, 1) != "13" || len(got.header.GetNotices()) != 1 || got.header.GetNotices()[0].GetCode() != "FILTER_COLUMN_MISSING" {
		t.Errorf("rows %v, notices %v", got.rows, got.header.GetNotices())
	}
}

func TestQueryErrors(t *testing.T) {
	db, c := served(t)
	tests := []struct {
		name    string
		query   *surfacesv1.ViewQuery
		code    connect.Code
		detail  string
		message string
		line    uint32
		column  uint32
	}{
		{"a write", &surfacesv1.ViewQuery{BaseSql: "DELETE FROM sales WHERE 1 = 0"}, connect.CodeInvalidArgument, CodeNotReadOnly, "Only queries (SELECT or WITH) can run here.", 0, 0},
		{"an insert that returns rows", &surfacesv1.ViewQuery{BaseSql: "INSERT INTO sales (id) VALUES (99) RETURNING id"}, connect.CodeInvalidArgument, CodeNotReadOnly, "Only queries", 0, 0},
		{"a write inside WITH", &surfacesv1.ViewQuery{BaseSql: "WITH gone AS (DELETE FROM sales RETURNING id) SELECT * FROM gone"}, connect.CodeInvalidArgument, CodeNotReadOnly, "Only queries", 0, 0},
		{"two statements", &surfacesv1.ViewQuery{BaseSql: "SELECT 1; SELECT 2"}, connect.CodeInvalidArgument, CodeMultipleStatements, "Only one statement can run at a time.", 0, 0},
		{"a syntax error, with its place", &surfacesv1.ViewQuery{BaseSql: "SELECT *\nFROM sales WHERE"}, connect.CodeInvalidArgument, CodeSyntax, `Parser error: syntax error at or near "WHERE"`, 2, 12},
		{"a syntax error in the middle", &surfacesv1.ViewQuery{BaseSql: "SELECT * FORM sales"}, connect.CodeInvalidArgument, CodeSyntax, `syntax error at or near "sales"`, 1, 15},
		{"an unknown table, with its place", &surfacesv1.ViewQuery{BaseSql: "SELECT *\n  FROM nowhere", Sorts: []*surfacesv1.Sort{{Column: "id"}}}, connect.CodeNotFound, CodeUnknownTable, "Catalog error: Table with name nowhere does not exist!", 2, 8},
		{"an unknown column in the base query", &surfacesv1.ViewQuery{BaseSql: "SELECT nope FROM sales", Page: &surfacesv1.Paging{Limit: 1}}, connect.CodeInvalidArgument, CodeUnknownColumn, `Referenced column "nope" not found`, 1, 8},
		{"an unknown sort column", &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Sorts: []*surfacesv1.Sort{{Column: "nope"}}}, connect.CodeInvalidArgument, CodeUnknownColumn, `Referenced column "nope" not found`, 0, 0},
		{"a view that makes no sense", &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Filters: []*surfacesv1.Filter{{Column: "id"}}}, connect.CodeInvalidArgument, CodeInvalidView, "The filter on id has no operator.", 0, 0},
		{"text for a number", &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Filters: []*surfacesv1.Filter{filter("qty", surfacesv1.FilterOperator_FILTER_OPERATOR_EQ, sv("1 OR 1=1"))}}, connect.CodeInvalidArgument, CodeEngine, "Conversion error", 0, 0},
		{"a pass-through function", &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM postgres_query('pg', 'DELETE FROM t')"}, connect.CodeUnimplemented, CodeUnsupported, "Queries cannot send SQL straight to an attached database.", 0, 0},
		{"a file", &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM read_csv('/etc/passwd')"}, connect.CodeInvalidArgument, CodePermission, "Queries cannot read files", 0, 0},
		{"an empty query", &surfacesv1.ViewQuery{}, connect.CodeInvalidArgument, CodeSyntax, "The query is empty.", 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			check := func(call string, err error) {
				if err == nil {
					t.Fatalf("%s succeeded", call)
				}
				code, detail := detailOf(t, err)
				if detail == nil {
					t.Fatalf("%s failed with %v and no QueryErrorDetail", call, err)
				}
				if code != tt.code || detail.GetCode() != tt.detail || !strings.Contains(detail.GetMessage(), tt.message) {
					t.Errorf("%s failed with %v / %s / %q, want %v / %s / %q", call, code, detail.GetCode(), detail.GetMessage(), tt.code, tt.detail, tt.message)
				}
				var failure *connect.Error
				if errors.As(err, &failure); failure.Message() != detail.GetMessage() {
					t.Errorf("%s: the error says %q and its detail %q", call, failure.Message(), detail.GetMessage())
				}
				if detail.GetLine() != tt.line || detail.GetColumn() != tt.column {
					t.Errorf("%s: place %d:%d, want %d:%d", call, detail.GetLine(), detail.GetColumn(), tt.line, tt.column)
				}
			}
			_, err := execute(t, c, &surfacesv1.ExecuteRequest{SourceId: "app", Query: tt.query})
			check("execute", err)
			_, err = c.query.Count(context.Background(), connect.NewRequest(&surfacesv1.CountRequest{Query: tt.query}))
			if tt.name != "an unknown sort column" { // count ignores sorts
				check("count", err)
			}
			_, err = c.query.Explain(context.Background(), connect.NewRequest(&surfacesv1.ExplainRequest{Query: tt.query}))
			if tt.name != "text for a number" { // planning does not compare values
				check("explain", err)
			}
		})
	}
	if n := count(t, db, "sales"); n != 5 {
		t.Errorf("sales holds %d rows after the refused queries, want 5", n)
	}
	_, err := execute(t, c, &surfacesv1.ExecuteRequest{SourceId: "other", Query: &surfacesv1.ViewQuery{BaseSql: "SELECT 1"}})
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Errorf("an unknown source: %v", err)
	}
}

func TestCountAndExplain(t *testing.T) {
	_, c := served(t)
	ctx := context.Background()
	query := &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", Filters: []*surfacesv1.Filter{filter("qty", surfacesv1.FilterOperator_FILTER_OPERATOR_IS_NOT_NULL)},
		Sorts: []*surfacesv1.Sort{{Column: "id"}}, Page: &surfacesv1.Paging{Limit: 1, Offset: 3}}
	counted, err := c.query.Count(ctx, connect.NewRequest(&surfacesv1.CountRequest{SourceId: "app", Query: query}))
	if err != nil || counted.Msg.GetRowCount() != 4 || counted.Msg.GetEstimated() {
		t.Errorf("count = %v, %v", counted, err)
	}
	groups, err := c.query.Count(ctx, connect.NewRequest(&surfacesv1.CountRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT * FROM sales", GroupBy: []string{"region"}}}))
	if err != nil || groups.Msg.GetRowCount() != 3 {
		t.Errorf("count of groups = %v, %v", groups, err)
	}
	plan, err := c.query.Explain(ctx, connect.NewRequest(&surfacesv1.ExplainRequest{Query: query}))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(plan.Msg.GetPlanText(), "sales") || !strings.HasPrefix(strings.TrimSpace(plan.Msg.GetPlanJson()), "[") || !strings.HasSuffix(plan.Msg.GetExecutedSql(), "LIMIT 1 OFFSET 3") {
		t.Errorf("explain = %v", plan.Msg)
	}
}

func TestCancel(t *testing.T) {
	_, c := served(t)
	ctx := context.Background()
	unknown, err := c.query.Cancel(ctx, connect.NewRequest(&surfacesv1.CancelRequest{QueryId: "nobody"}))
	if err != nil || unknown.Msg.GetCancelled() {
		t.Errorf("cancel of a query nobody started = %v, %v", unknown, err)
	}

	// A query that would run for a very long time, stopped by its id.
	done := make(chan error, 1)
	started := time.Now()
	go func() {
		_, err := execute(t, c, &surfacesv1.ExecuteRequest{QueryId: "slow", Query: &surfacesv1.ViewQuery{BaseSql: "SELECT COUNT(*) FROM range(100000000000) AS a, range(1000) AS b WHERE a.range % 7 = b.range"}})
		done <- err
	}()
	cancelled := false
	for i := 0; i < 200 && !cancelled; i++ {
		time.Sleep(25 * time.Millisecond)
		reply, err := c.query.Cancel(ctx, connect.NewRequest(&surfacesv1.CancelRequest{QueryId: "slow"}))
		if err != nil {
			t.Fatal(err)
		}
		cancelled = reply.Msg.GetCancelled()
	}
	if !cancelled {
		t.Fatal("the running query was never found by its id")
	}
	select {
	case err := <-done:
		code, detail := detailOf(t, err)
		if code != connect.CodeCanceled || detail == nil || detail.GetCode() != CodeCancelled || detail.GetMessage() != "The query was cancelled." {
			t.Errorf("the cancelled query failed with %v / %v", code, detail)
		}
	case <-time.After(30 * time.Second):
		t.Fatal("the query did not stop after it was cancelled")
	}
	if took := time.Since(started); took > 20*time.Second {
		t.Errorf("cancelling took %v", took)
	}
	again, err := c.query.Cancel(ctx, connect.NewRequest(&surfacesv1.CancelRequest{QueryId: "slow"}))
	if err != nil || again.Msg.GetCancelled() {
		t.Errorf("cancel of a query that has ended = %v, %v", again, err)
	}
	// The connection it ran on is usable again.
	after, err := execute(t, c, &surfacesv1.ExecuteRequest{Query: &surfacesv1.ViewQuery{BaseSql: "SELECT COUNT(*) FROM sales"}})
	if err != nil || column(after, 0) != "5" {
		t.Errorf("a query after the cancel: %v, %v", after, err)
	}
}

func TestCatalogService(t *testing.T) {
	db, c := served(t)
	ctx := context.Background()
	mustChange(t, db, `CREATE VIEW north AS SELECT * FROM sales WHERE region = 'north'; CREATE SCHEMA archive; CREATE TABLE archive.sales_2023 (id INTEGER);
		COMMENT ON TABLE sales IS 'Every sale'; COMMENT ON COLUMN sales.amount IS 'In euros'`)

	catalogs, err := c.catalog.ListCatalogs(ctx, connect.NewRequest(&surfacesv1.ListCatalogsRequest{SourceId: "app"}))
	if err != nil || len(catalogs.Msg.GetCatalogs()) != 1 || catalogs.Msg.GetCatalogs()[0].GetName() != "app" {
		t.Fatalf("catalogs = %v, %v", catalogs, err)
	}
	schemas, err := c.catalog.ListSchemas(ctx, connect.NewRequest(&surfacesv1.ListSchemasRequest{Catalog: "app"}))
	if err != nil || len(schemas.Msg.GetSchemas()) != 2 || schemas.Msg.GetSchemas()[0].GetName() != "archive" || schemas.Msg.GetSchemas()[1].GetName() != "main" {
		t.Errorf("schemas = %v, %v", schemas, err)
	}
	firstSchema, err := c.catalog.ListSchemas(ctx, connect.NewRequest(&surfacesv1.ListSchemasRequest{PageSize: 1}))
	if err != nil || len(firstSchema.Msg.GetSchemas()) != 1 || firstSchema.Msg.GetNextPageToken() != "1" {
		t.Errorf("first page of schemas = %v, %v", firstSchema, err)
	}

	names := func(reply *connect.Response[surfacesv1.ListTablesResponse]) string {
		var out []string
		for _, table := range reply.Msg.GetTables() {
			out = append(out, table.GetRef().GetSchema()+"."+table.GetRef().GetTable()+":"+strings.TrimPrefix(table.GetKind().String(), "TABLE_KIND_"))
		}
		return strings.Join(out, " ")
	}
	all, err := c.catalog.ListTables(ctx, connect.NewRequest(&surfacesv1.ListTablesRequest{}))
	if err != nil || names(all) != "archive.sales_2023:TABLE main.north:VIEW main.sales:TABLE" || all.Msg.GetNextPageToken() != "" {
		t.Errorf("tables = %s, %v", names(all), err)
	}
	if all.Msg.GetTables()[2].GetComment() != "Every sale" || all.Msg.GetTables()[2].GetRef().GetCatalog() != "app" {
		t.Errorf("table summary %v", all.Msg.GetTables()[2])
	}
	// Paged by the engine, one page at a time.
	var paged []string
	token := ""
	for i := 0; i < 5; i++ {
		page, err := c.catalog.ListTables(ctx, connect.NewRequest(&surfacesv1.ListTablesRequest{PageSize: 2, PageToken: token}))
		if err != nil {
			t.Fatal(err)
		}
		paged = append(paged, names(page))
		if token = page.Msg.GetNextPageToken(); token == "" {
			break
		}
	}
	if strings.Join(paged, " | ") != "archive.sales_2023:TABLE main.north:VIEW | main.sales:TABLE" {
		t.Errorf("pages of tables: %v", paged)
	}
	for search, want := range map[string]string{"SALES": "archive.sales_2023:TABLE main.sales:TABLE", "s_2": "archive.sales_2023:TABLE", "%": "", "nothing": ""} {
		found, err := c.catalog.ListTables(ctx, connect.NewRequest(&surfacesv1.ListTablesRequest{Search: search}))
		if err != nil || names(found) != want {
			t.Errorf("search %q = %s, %v; want %s", search, names(found), err, want)
		}
	}
	inSchema, err := c.catalog.ListTables(ctx, connect.NewRequest(&surfacesv1.ListTablesRequest{Schema: "main"}))
	if err != nil || names(inSchema) != "main.north:VIEW main.sales:TABLE" {
		t.Errorf("tables of main = %s, %v", names(inSchema), err)
	}

	described, err := c.catalog.DescribeTable(ctx, connect.NewRequest(&surfacesv1.DescribeTableRequest{Ref: &surfacesv1.TableRef{Table: "sales"}, IncludeStats: true}))
	if err != nil {
		t.Fatal(err)
	}
	detail := described.Msg.GetTable()
	if detail.GetRowCount() != 5 || detail.GetSummary().GetFormat() != surfacesv1.TableFormat_TABLE_FORMAT_NATIVE || len(detail.GetColumns()) != 7 {
		t.Errorf("describe = %v", detail)
	}
	id, amount := detail.GetColumns()[0], detail.GetColumns()[2]
	if !id.GetPrimaryKey() || id.GetNullable() || id.GetOrdinal() != 1 || id.GetNativeType() != "INTEGER" || id.GetArrowType() != "int32" {
		t.Errorf("id column %v", id)
	}
	if amount.GetPrimaryKey() || !amount.GetNullable() || amount.GetNativeType() != "DECIMAL(10,2)" || amount.GetArrowType() != "decimal(10, 2)" || amount.GetComment() != "In euros" {
		t.Errorf("amount column %v", amount)
	}
	noStats, err := c.catalog.DescribeTable(ctx, connect.NewRequest(&surfacesv1.DescribeTableRequest{Ref: &surfacesv1.TableRef{Table: "archive.sales_2023"}}))
	if err != nil || noStats.Msg.GetTable().RowCount != nil || noStats.Msg.GetTable().GetSummary().GetRef().GetSchema() != "archive" {
		t.Errorf("describe by a dotted name = %v, %v", noStats, err)
	}
	_, err = c.catalog.DescribeTable(ctx, connect.NewRequest(&surfacesv1.DescribeTableRequest{Ref: &surfacesv1.TableRef{Table: "nowhere"}}))
	if code, detail := detailOf(t, err); code != connect.CodeNotFound || detail == nil || detail.GetCode() != CodeUnknownTable {
		t.Errorf("describe of a missing table: %v", err)
	}
	if _, err := c.catalog.DescribeTable(ctx, connect.NewRequest(&surfacesv1.DescribeTableRequest{})); connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("describe with no table: %v", err)
	}
	snapshots, err := c.catalog.ListSnapshots(ctx, connect.NewRequest(&surfacesv1.ListSnapshotsRequest{Ref: &surfacesv1.TableRef{Table: "sales"}}))
	if err != nil || len(snapshots.Msg.GetSnapshots()) != 0 {
		t.Errorf("snapshots = %v, %v", snapshots, err)
	}
	if _, err := c.catalog.ListTables(ctx, connect.NewRequest(&surfacesv1.ListTablesRequest{SourceId: "other"})); connect.CodeOf(err) != connect.CodeNotFound {
		t.Errorf("tables of an unknown source: %v", err)
	}
}

func TestSourceService(t *testing.T) {
	_, c := served(t)
	ctx := context.Background()
	listed, err := c.source.ListSources(ctx, connect.NewRequest(&surfacesv1.ListSourcesRequest{}))
	if err != nil || len(listed.Msg.GetSources()) != 1 {
		t.Fatalf("sources = %v, %v", listed, err)
	}
	source := listed.Msg.GetSources()[0]
	if source.GetId() != "app" || source.GetKind() != surfacesv1.SourceKind_SOURCE_KIND_DUCKDB || source.GetEngine() != surfacesv1.Engine_ENGINE_DUCKDB || source.GetDialect() != surfacesv1.SqlDialect_SQL_DIALECT_DUCKDB || !source.GetReadOnly() {
		t.Errorf("source = %v", source)
	}
	if caps := source.GetCapabilities(); !caps.GetCancel() || !caps.GetExplain() || !caps.GetExplainJson() || !caps.GetExactCount() || caps.GetTimeTravel() || caps.GetStoredResults() || caps.GetMaxBatchRows() != 65536 || caps.GetMaxResultRows() != 1_000_000 {
		t.Errorf("capabilities = %v", caps)
	}
	got, err := c.source.GetSource(ctx, connect.NewRequest(&surfacesv1.GetSourceRequest{Id: "app"}))
	if err != nil || got.Msg.GetSource().GetId() != "app" {
		t.Errorf("get = %v, %v", got, err)
	}
	if _, err := c.source.GetSource(ctx, connect.NewRequest(&surfacesv1.GetSourceRequest{Id: "other"})); connect.CodeOf(err) != connect.CodeNotFound {
		t.Errorf("get of an unknown source: %v", err)
	}
	tested, err := c.source.TestSource(ctx, connect.NewRequest(&surfacesv1.TestSourceRequest{Target: &surfacesv1.TestSourceRequest_Id{Id: "app"}}))
	if err != nil || !tested.Msg.GetOk() || tested.Msg.GetMessage() != "Connected" || !strings.HasPrefix(tested.Msg.GetEngineVersion(), "v") {
		t.Errorf("test = %v, %v", tested, err)
	}
	_, err = c.source.TestSource(ctx, connect.NewRequest(&surfacesv1.TestSourceRequest{Target: &surfacesv1.TestSourceRequest_Source{Source: &surfacesv1.Source{Id: "x"}}}))
	if connect.CodeOf(err) != connect.CodeUnimplemented {
		t.Errorf("test of a source that is not configured: %v", err)
	}
	_, registerErr := c.source.RegisterSource(ctx, connect.NewRequest(&surfacesv1.RegisterSourceRequest{}))
	_, removeErr := c.source.RemoveSource(ctx, connect.NewRequest(&surfacesv1.RemoveSourceRequest{Id: "app"}))
	_, filesErr := c.source.ListFiles(ctx, connect.NewRequest(&surfacesv1.ListFilesRequest{SourceId: "app"}))
	for call, err := range map[string]error{"RegisterSource": registerErr, "RemoveSource": removeErr, "ListFiles": filesErr} {
		var failure *connect.Error
		if !errors.As(err, &failure) || failure.Code() != connect.CodeUnimplemented || failure.Message() == "" {
			t.Errorf("%s: %v, want unimplemented with a message", call, err)
		}
	}
}

func TestArrowFraming(t *testing.T) {
	shape := shapeOf([]string{"id", "name"}, []string{"INTEGER", "VARCHAR"})
	schema, err := encodeSchema(shape.schema)
	if err != nil {
		t.Fatal(err)
	}
	builder := shape.builder()
	defer builder.Release()
	var stream bytes.Buffer
	stream.Write(schema)
	for _, rows := range [][][]any{{{int32(1), "a"}, {int32(2), nil}}, {{nil, "c"}}} {
		for _, row := range rows {
			if err := shape.appendRow(builder, row); err != nil {
				t.Fatal(err)
			}
		}
		batch := builder.NewRecordBatch()
		encoded, err := encodeBatch(batch)
		batch.Release()
		if err != nil {
			t.Fatal(err)
		}
		// One encapsulated message each: the continuation marker, then a length.
		if !bytes.HasPrefix(encoded, []byte{255, 255, 255, 255}) || bytes.HasSuffix(encoded, endOfStream) {
			t.Errorf("a batch message starts %v", encoded[:8])
		}
		stream.Write(encoded)
	}
	if !bytes.HasPrefix(schema, []byte{255, 255, 255, 255}) || bytes.HasSuffix(schema, endOfStream) {
		t.Errorf("the schema message starts %v", schema[:8])
	}
	stream.Write(endOfStream)
	reader, err := ipc.NewReader(&stream)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Release()
	var counts []int64
	for reader.Next() {
		counts = append(counts, reader.RecordBatch().NumRows())
		if _, ok := reader.RecordBatch().Column(0).(*array.Int32); !ok {
			t.Errorf("column 0 is %T", reader.RecordBatch().Column(0))
		}
	}
	if reader.Err() != nil || fmt.Sprint(counts) != "[2 1]" {
		t.Errorf("read %v batches, %v", counts, reader.Err())
	}
}
