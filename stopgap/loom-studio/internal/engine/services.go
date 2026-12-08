package engine

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"connectrpc.com/connect"

	surfacesv1 "github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1"
	"github.com/teradata-labs/loom-studio/gensurfaces/surfaces/v1/surfacesv1connect"
)

const (
	defaultBatchRows = 4096
	maxBatchRows     = 65_536
	maxResultRows    = 1_000_000
)

// Mount is one Connect handler: the path prefix connect-go returns and its handler.
type Mount struct {
	Path    string
	Handler http.Handler
}

// Handlers returns QueryService, CatalogService and SourceService for this database.
func (d *DB) Handlers(opts ...connect.HandlerOption) []Mount {
	queryPath, queryHandler := surfacesv1connect.NewQueryServiceHandler(&queryService{db: d}, opts...)
	catalogPath, catalogHandler := surfacesv1connect.NewCatalogServiceHandler(&catalogService{db: d}, opts...)
	sourcePath, sourceHandler := surfacesv1connect.NewSourceServiceHandler(&sourceService{db: d}, opts...)
	return []Mount{{queryPath, queryHandler}, {catalogPath, catalogHandler}, {sourcePath, sourceHandler}}
}

// checkSource accepts the one source this database is; an empty id means it too.
func checkSource(id string) error {
	if id == "" || id == SourceID {
		return nil
	}
	return connect.NewError(connect.CodeNotFound, fmt.Errorf("Unknown source: %s", id))
}

// ---- QueryService ----

type queryService struct {
	surfacesv1connect.UnimplementedQueryServiceHandler
	db *DB
}

// opened is a view running on the engine.
type opened struct {
	rows    *sql.Rows
	release func()
	plan    *rewritten
	notices []*surfacesv1.Notice
}

func (o *opened) close() {
	if o.rows != nil {
		_ = o.rows.Close()
	}
	o.release()
}

type builder func(query *surfacesv1.ViewQuery) (*rewritten, error)

// located adds to a failure where in the person's SQL it is. The SQL that
// failed was usually a rewritten form, so the base query is planned on its own
// (not run) and the engine's position for that is used.
func (d *DB) located(ctx context.Context, err error, query *surfacesv1.ViewQuery) error {
	var failure *QueryError
	if !errors.As(err, &failure) || failure.Line > 0 || failure.Code == CodeCancelled || failure.Code == CodeInvalidView || failure.Code == CodeNotReadOnly || failure.Code == CodeMultipleStatements || failure.Code == CodeUnsupported {
		return err
	}
	base := trimStatement(query.GetBaseSql())
	if base == "" {
		return err
	}
	var params []any
	for _, p := range query.GetParameters() {
		value, paramErr := paramValue(p)
		if paramErr != nil {
			return err
		}
		params = append(params, value)
	}
	conn, release, openErr := d.reader(ctx)
	if openErr != nil {
		return err
	}
	defer release()
	const prefix = "EXPLAIN "
	rows, planErr := conn.QueryContext(ctx, prefix+base, params...)
	if planErr == nil {
		_ = rows.Close()
		return err
	}
	var again *QueryError
	if errors.As(engineError(ctx, planErr, len(prefix)), &again) && again.Position >= 0 {
		offset := strings.Index(query.GetBaseSql(), base)
		if offset < 0 {
			offset = 0
		}
		copied := *failure
		copied.Line, copied.Column = lineAndColumn(query.GetBaseSql(), offset+again.Position)
		return &copied
	}
	return err
}

// openView checks the base query, writes the view around it and starts it in a read-only transaction.
func (d *DB) openView(ctx context.Context, query *surfacesv1.ViewQuery, build builder) (*opened, error) {
	conn, release, err := d.reader(ctx)
	if err != nil {
		return nil, err
	}
	if err := inspectSelect(ctx, conn, query.GetBaseSql()); err != nil {
		release()
		return nil, err
	}
	plan, err := build(query)
	if err != nil {
		release()
		return nil, err
	}
	rows, err := conn.QueryContext(ctx, plan.SQL, plan.Params...)
	if err != nil {
		release()
		return nil, engineError(ctx, err, 0)
	}
	return &opened{rows: rows, release: release, plan: plan, notices: plan.Notices}, nil
}

// open runs a view. A filter can name a column the view's own rows lack, such
// as a page-wide filter over a daily total: when the engine says a column is
// unknown, the base query's columns are read (no rows), the filters on missing
// columns are dropped with a notice saying so, and the view runs once more.
func (d *DB) open(ctx context.Context, query *surfacesv1.ViewQuery, build builder) (*opened, error) {
	view, err := d.openView(ctx, query, build)
	if err == nil {
		return view, nil
	}
	var failure *QueryError
	if !errors.As(err, &failure) || failure.Code != CodeUnknownColumn || len(query.GetFilters()) == 0 {
		return nil, err
	}
	probe, probeErr := d.openView(ctx, query, func(q *surfacesv1.ViewQuery) (*rewritten, error) { return columnsQuery(q) })
	if probeErr != nil {
		return nil, err
	}
	columns, columnsErr := probe.rows.Columns()
	probe.close()
	if columnsErr != nil {
		return nil, err
	}
	fewer, notices := withoutMissingFilters(query, columns)
	if len(notices) == 0 {
		return nil, err
	}
	view, againErr := d.openView(ctx, fewer, build)
	if againErr != nil {
		return nil, againErr
	}
	view.notices = append(notices, view.notices...)
	return view, nil
}

func (d *DB) track(queryID string, cancel context.CancelFunc) func() {
	if queryID == "" {
		return func() {}
	}
	d.mu.Lock()
	d.running[queryID] = cancel
	d.mu.Unlock()
	return func() {
		d.mu.Lock()
		delete(d.running, queryID)
		d.mu.Unlock()
	}
}

func (s *queryService) Execute(ctx context.Context, req *connect.Request[surfacesv1.ExecuteRequest], stream *connect.ServerStream[surfacesv1.ExecuteResponse]) error {
	started := time.Now()
	request := req.Msg
	if err := checkSource(request.GetSourceId()); err != nil {
		return err
	}
	query := request.GetQuery()
	if query == nil {
		query = &surfacesv1.ViewQuery{}
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer s.db.track(request.GetQueryId(), cancel)()

	fail := func(err error) error {
		// A query stopped by Cancel fails as cancelled, whatever the engine said as it stopped.
		if ctx.Err() != nil {
			err = newQueryError(CodeCancelled, "The query was cancelled.")
		}
		return connectError(s.db.located(context.WithoutCancel(ctx), err, query))
	}

	view, err := s.db.open(ctx, query, func(q *surfacesv1.ViewQuery) (*rewritten, error) { return rewriteQuery(q, true) })
	if err != nil {
		return fail(err)
	}
	defer view.close()

	types, err := view.rows.ColumnTypes()
	if err != nil {
		return fail(engineError(ctx, err, 0))
	}
	names := make([]string, len(types))
	natives := make([]string, len(types))
	for i, t := range types {
		names[i] = t.Name()
		natives[i] = t.DatabaseTypeName()
	}
	shape := shapeOf(names, natives)
	schemaBytes, err := encodeSchema(shape.schema)
	if err != nil {
		return fail(err)
	}
	columns := make([]*surfacesv1.ResultColumn, len(names))
	for i, name := range names {
		columns[i] = &surfacesv1.ResultColumn{Name: name, NativeType: natives[i], Sortable: shape.columns[i].scalar, Filterable: shape.columns[i].scalar}
	}
	if err := stream.Send(&surfacesv1.ExecuteResponse{Part: &surfacesv1.ExecuteResponse_Header{Header: &surfacesv1.ResultHeader{
		ArrowSchema: schemaBytes,
		ExecutedSql: view.plan.Shown,
		RewriteMode: view.plan.Mode,
		Notices:     view.notices,
		Columns:     columns,
		QueryId:     request.GetQueryId(),
	}}}); err != nil {
		return err
	}

	batchRows := int(request.GetBatchRows())
	if batchRows <= 0 {
		batchRows = defaultBatchRows
	}
	batchRows = min(batchRows, maxBatchRows)
	// With a page, one row past it was asked for: it is never sent, and says there is a next page.
	room := maxResultRows
	if view.plan.Peeked {
		room = int(view.plan.Limit)
	}
	builder := shape.builder()
	defer builder.Release()
	pending, total := 0, 0
	more := false
	flush := func() error {
		if pending == 0 {
			return nil
		}
		batch := builder.NewRecordBatch()
		defer batch.Release()
		encoded, err := encodeBatch(batch)
		if err != nil {
			return fail(err)
		}
		rows := uint64(pending)
		pending = 0
		return stream.Send(&surfacesv1.ExecuteResponse{Part: &surfacesv1.ExecuteResponse_Batch{Batch: &surfacesv1.ResultBatch{ArrowBatch: encoded, RowCount: rows}}})
	}
	for view.rows.Next() {
		if total >= room {
			more = true
			break
		}
		values, err := scanRow(view.rows, len(names))
		if err != nil {
			return fail(engineError(ctx, err, 0))
		}
		if err := shape.appendRow(builder, values); err != nil {
			return fail(err)
		}
		pending++
		total++
		if pending >= batchRows {
			if err := flush(); err != nil {
				return err
			}
		}
	}
	if err := view.rows.Err(); err != nil {
		return fail(engineError(ctx, err, 0))
	}
	if ctx.Err() != nil {
		return fail(ctx.Err())
	}
	if err := flush(); err != nil {
		return err
	}
	footer := &surfacesv1.ResultFooter{TotalRowsReturned: uint64(total), ElapsedMs: uint64(time.Since(started).Milliseconds())}
	if more {
		if view.plan.Peeked {
			footer.NextCursor = encodeCursor(view.plan.Offset + uint64(view.plan.Limit))
		} else {
			footer.Truncated = true
		}
	}
	return stream.Send(&surfacesv1.ExecuteResponse{Part: &surfacesv1.ExecuteResponse_Footer{Footer: footer}})
}

func (s *queryService) Cancel(_ context.Context, req *connect.Request[surfacesv1.CancelRequest]) (*connect.Response[surfacesv1.CancelResponse], error) {
	s.db.mu.Lock()
	cancel, found := s.db.running[req.Msg.GetQueryId()]
	s.db.mu.Unlock()
	if found {
		cancel()
	}
	return connect.NewResponse(&surfacesv1.CancelResponse{Cancelled: found}), nil
}

func (s *queryService) Explain(ctx context.Context, req *connect.Request[surfacesv1.ExplainRequest]) (*connect.Response[surfacesv1.ExplainResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	query := req.Msg.GetQuery()
	if query == nil {
		query = &surfacesv1.ViewQuery{}
	}
	fail := func(err error) (*connect.Response[surfacesv1.ExplainResponse], error) {
		return nil, connectError(s.db.located(ctx, err, query))
	}
	conn, release, err := s.db.reader(ctx)
	if err != nil {
		return fail(err)
	}
	defer release()
	if err := inspectSelect(ctx, conn, query.GetBaseSql()); err != nil {
		return fail(err)
	}
	plan, err := rewriteQuery(query, false)
	if err != nil {
		return fail(err)
	}
	explain := func(prefix string) (string, error) {
		rows, err := conn.QueryContext(ctx, prefix+plan.SQL, plan.Params...)
		if err != nil {
			return "", engineError(ctx, err, len(prefix))
		}
		defer rows.Close()
		var parts []string
		for rows.Next() {
			var key, value sql.NullString
			if err := rows.Scan(&key, &value); err != nil {
				return "", engineError(ctx, err, 0)
			}
			parts = append(parts, value.String)
		}
		return strings.Join(parts, "\n"), engineError(ctx, rows.Err(), 0)
	}
	text, err := explain("EXPLAIN ")
	if err != nil {
		return fail(err)
	}
	asJSON, err := explain("EXPLAIN (FORMAT JSON) ")
	if err != nil {
		return fail(err)
	}
	return connect.NewResponse(&surfacesv1.ExplainResponse{PlanText: text, PlanJson: asJSON, ExecutedSql: plan.SQL}), nil
}

func (s *queryService) Count(ctx context.Context, req *connect.Request[surfacesv1.CountRequest]) (*connect.Response[surfacesv1.CountResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	query := req.Msg.GetQuery()
	if query == nil {
		query = &surfacesv1.ViewQuery{}
	}
	view, err := s.db.open(ctx, query, countQuery)
	if err != nil {
		return nil, connectError(s.db.located(ctx, err, query))
	}
	defer view.close()
	var count int64
	for view.rows.Next() {
		if err := view.rows.Scan(&count); err != nil {
			return nil, connectError(engineError(ctx, err, 0))
		}
	}
	if err := view.rows.Err(); err != nil {
		return nil, connectError(s.db.located(ctx, engineError(ctx, err, 0), query))
	}
	return connect.NewResponse(&surfacesv1.CountResponse{RowCount: uint64(count), Estimated: false}), nil
}

// ---- CatalogService ----

type catalogService struct {
	surfacesv1connect.UnimplementedCatalogServiceHandler
	db *DB
}

func (s *catalogService) ListCatalogs(ctx context.Context, req *connect.Request[surfacesv1.ListCatalogsRequest]) (*connect.Response[surfacesv1.ListCatalogsResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	conn, release, err := s.db.reader(ctx)
	if err != nil {
		return nil, connectError(err)
	}
	defer release()
	rows, err := conn.QueryContext(ctx, `SELECT database_name, comment FROM duckdb_databases() WHERE NOT internal AND `+hiddenCatalog+` ORDER BY database_name <> current_database(), database_name`)
	if err != nil {
		return nil, connectError(engineError(ctx, err, 0))
	}
	defer rows.Close()
	out := &surfacesv1.ListCatalogsResponse{}
	for rows.Next() {
		var name string
		var comment sql.NullString
		if err := rows.Scan(&name, &comment); err != nil {
			return nil, connectError(engineError(ctx, err, 0))
		}
		out.Catalogs = append(out.Catalogs, &surfacesv1.Catalog{Name: name, Comment: comment.String})
	}
	if err := rows.Err(); err != nil {
		return nil, connectError(engineError(ctx, err, 0))
	}
	return connect.NewResponse(out), nil
}

// pageOffset reads a page token, which is the number of entries already given.
func pageOffset(token string) int {
	n, err := strconv.Atoi(token)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

func (s *catalogService) ListSchemas(ctx context.Context, req *connect.Request[surfacesv1.ListSchemasRequest]) (*connect.Response[surfacesv1.ListSchemasResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	conn, release, err := s.db.reader(ctx)
	if err != nil {
		return nil, connectError(err)
	}
	defer release()
	// With no catalog named, the project's own database is meant.
	query := `SELECT database_name, schema_name, comment FROM duckdb_schemas() WHERE ` + hiddenCatalog + ` AND ` + hiddenSchemas
	var args []any
	if catalog := req.Msg.GetCatalog(); catalog != "" {
		query += ` AND lower(database_name) = lower(?)`
		args = append(args, catalog)
	} else {
		query += ` AND database_name = current_database()`
	}
	query += ` ORDER BY schema_name`
	offset := pageOffset(req.Msg.GetPageToken())
	size := int(req.Msg.GetPageSize())
	if size > 0 {
		query += fmt.Sprintf(` LIMIT %d OFFSET %d`, size+1, offset)
	}
	rows, err := conn.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, connectError(engineError(ctx, err, 0))
	}
	defer rows.Close()
	out := &surfacesv1.ListSchemasResponse{}
	for rows.Next() {
		var catalog, name string
		var comment sql.NullString
		if err := rows.Scan(&catalog, &name, &comment); err != nil {
			return nil, connectError(engineError(ctx, err, 0))
		}
		out.Schemas = append(out.Schemas, &surfacesv1.Schema{Catalog: catalog, Name: name, Comment: comment.String})
	}
	if err := rows.Err(); err != nil {
		return nil, connectError(engineError(ctx, err, 0))
	}
	if size > 0 && len(out.Schemas) > size {
		out.Schemas = out.Schemas[:size]
		out.NextPageToken = strconv.Itoa(offset + size)
	}
	return connect.NewResponse(out), nil
}

func tableKind(kind string) surfacesv1.TableKind {
	if kind == "view" {
		return surfacesv1.TableKind_TABLE_KIND_VIEW
	}
	return surfacesv1.TableKind_TABLE_KIND_TABLE
}

func (d *DB) summaryOf(t Table) *surfacesv1.TableSummary {
	format := surfacesv1.TableFormat_TABLE_FORMAT_UNSPECIFIED
	d.mu.Lock()
	_, attached := d.attached[strings.ToLower(t.Catalog)]
	d.mu.Unlock()
	if !attached && t.Kind == "table" {
		format = surfacesv1.TableFormat_TABLE_FORMAT_NATIVE
	}
	return &surfacesv1.TableSummary{
		Ref:     &surfacesv1.TableRef{Catalog: t.Catalog, Schema: t.Schema, Table: t.Name},
		Kind:    tableKind(t.Kind),
		Format:  format,
		Comment: t.Description,
	}
}

func (s *catalogService) ListTables(ctx context.Context, req *connect.Request[surfacesv1.ListTablesRequest]) (*connect.Response[surfacesv1.ListTablesResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	conn, release, err := s.db.reader(ctx)
	if err != nil {
		return nil, connectError(err)
	}
	defer release()
	offset := pageOffset(req.Msg.GetPageToken())
	size := int(req.Msg.GetPageSize())
	filter := tableFilter{catalog: req.Msg.GetCatalog(), schema: req.Msg.GetSchema(), search: req.Msg.GetSearch()}
	if size > 0 {
		// The engine cuts the page; one extra row says whether there is another.
		filter.limit, filter.offset = size+1, offset
	}
	tables, err := listTables(ctx, conn, filter)
	if err != nil {
		return nil, connectError(err)
	}
	out := &surfacesv1.ListTablesResponse{}
	if size > 0 && len(tables) > size {
		tables = tables[:size]
		out.NextPageToken = strconv.Itoa(offset + size)
	}
	for _, t := range tables {
		out.Tables = append(out.Tables, s.db.summaryOf(t))
	}
	return connect.NewResponse(out), nil
}

func (s *catalogService) DescribeTable(ctx context.Context, req *connect.Request[surfacesv1.DescribeTableRequest]) (*connect.Response[surfacesv1.DescribeTableResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	ref := req.Msg.GetRef()
	if ref == nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("A table is required."))
	}
	conn, release, err := s.db.reader(ctx)
	if err != nil {
		return nil, connectError(err)
	}
	defer release()
	table, err := findTable(ctx, conn, ref.GetCatalog(), ref.GetSchema(), ref.GetTable())
	if err != nil && ref.GetCatalog() == "" && ref.GetSchema() == "" {
		// A name written as SQL writes it (schema.table, or catalog.schema.table) with nothing else said:
		// tried as one name first, then as its parts, so callers that hold only a name still reach the table.
		if parts, ok := splitName(ref.GetTable()); ok && len(parts) > 1 {
			var again *Table
			var againErr error
			if len(parts) == 3 {
				again, againErr = findTable(ctx, conn, parts[0], parts[1], parts[2])
			} else {
				again, againErr = findTable(ctx, conn, "", parts[0], parts[1])
				if againErr != nil {
					again, againErr = findTable(ctx, conn, parts[0], "", parts[1])
				}
			}
			if againErr == nil {
				table, err = again, nil
			}
		}
	}
	if err != nil {
		return nil, connectError(err)
	}
	detail := &surfacesv1.TableDetail{Summary: s.db.summaryOf(*table)}
	for i, c := range table.Columns {
		detail.Columns = append(detail.Columns, &surfacesv1.Column{
			Name:       c.Name,
			NativeType: c.Type,
			ArrowType:  arrowTypeOf(c.Type).arrow.String(),
			Nullable:   c.Nullable,
			Comment:    c.Description,
			Ordinal:    uint32(i + 1),
			PrimaryKey: c.Key,
		})
	}
	if req.Msg.GetIncludeStats() {
		var count int64
		name := quoteIdent(table.Catalog) + "." + quoteIdent(table.Schema) + "." + quoteIdent(table.Name)
		if err := conn.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+name).Scan(&count); err != nil {
			return nil, connectError(engineError(ctx, err, 0))
		}
		rows := uint64(count)
		detail.RowCount = &rows
	}
	return connect.NewResponse(&surfacesv1.DescribeTableResponse{Table: detail}), nil
}

func (s *catalogService) ListSnapshots(_ context.Context, req *connect.Request[surfacesv1.ListSnapshotsRequest]) (*connect.Response[surfacesv1.ListSnapshotsResponse], error) {
	if err := checkSource(req.Msg.GetSourceId()); err != nil {
		return nil, err
	}
	if req.Msg.GetRef() == nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, errors.New("A table is required."))
	}
	// A DuckDB database keeps no snapshots to travel to.
	return connect.NewResponse(&surfacesv1.ListSnapshotsResponse{}), nil
}

// ---- SourceService ----

type sourceService struct {
	surfacesv1connect.UnimplementedSourceServiceHandler
	db *DB
}

var connectionKinds = map[string]surfacesv1.ConnectionKind{
	"duckdb":   surfacesv1.ConnectionKind_CONNECTION_KIND_DATABASE_FILE,
	"sqlite":   surfacesv1.ConnectionKind_CONNECTION_KIND_DATABASE_FILE,
	"postgres": surfacesv1.ConnectionKind_CONNECTION_KIND_POSTGRES,
	// The contract has no kind for MySQL yet.
	"mysql": surfacesv1.ConnectionKind_CONNECTION_KIND_UNSPECIFIED,
}

func (d *DB) attachments() []attachment {
	d.mu.Lock()
	defer d.mu.Unlock()
	out := make([]attachment, 0, len(d.attached))
	for _, a := range d.attached {
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].name < out[j].name })
	return out
}

func (d *DB) describeSource() *surfacesv1.Source {
	source := &surfacesv1.Source{
		Id:          SourceID,
		DisplayName: "App database",
		Kind:        surfacesv1.SourceKind_SOURCE_KIND_DUCKDB,
		Engine:      surfacesv1.Engine_ENGINE_DUCKDB,
		Dialect:     surfacesv1.SqlDialect_SQL_DIALECT_DUCKDB,
		// What the browser reaches is read-only; changes go through the app's own tools.
		ReadOnly: true,
		Capabilities: &surfacesv1.Capabilities{
			Cancel:        true,
			Explain:       true,
			ExplainJson:   true,
			TimeTravel:    false,
			KeysetPaging:  false,
			ExactCount:    true,
			ColumnStats:   false,
			MaxBatchRows:  maxBatchRows,
			MaxResultRows: maxResultRows,
			StoredResults: false,
		},
	}
	for _, a := range d.attachments() {
		source.Connections = append(source.Connections, &surfacesv1.Connection{Name: a.name, Kind: connectionKinds[a.kind], Scope: a.shown})
	}
	return source
}

func (s *sourceService) ListSources(context.Context, *connect.Request[surfacesv1.ListSourcesRequest]) (*connect.Response[surfacesv1.ListSourcesResponse], error) {
	return connect.NewResponse(&surfacesv1.ListSourcesResponse{Sources: []*surfacesv1.Source{s.db.describeSource()}}), nil
}

func (s *sourceService) GetSource(_ context.Context, req *connect.Request[surfacesv1.GetSourceRequest]) (*connect.Response[surfacesv1.GetSourceResponse], error) {
	if err := checkSource(req.Msg.GetId()); err != nil {
		return nil, err
	}
	return connect.NewResponse(&surfacesv1.GetSourceResponse{Source: s.db.describeSource()}), nil
}

const sourcesFixed = "A project has one source, its own database. Attach other databases to it from the app."

func (s *sourceService) RegisterSource(context.Context, *connect.Request[surfacesv1.RegisterSourceRequest]) (*connect.Response[surfacesv1.RegisterSourceResponse], error) {
	return nil, connect.NewError(connect.CodeUnimplemented, errors.New(sourcesFixed))
}

func (s *sourceService) RemoveSource(context.Context, *connect.Request[surfacesv1.RemoveSourceRequest]) (*connect.Response[surfacesv1.RemoveSourceResponse], error) {
	return nil, connect.NewError(connect.CodeUnimplemented, errors.New(sourcesFixed))
}

func (s *sourceService) ListFiles(context.Context, *connect.Request[surfacesv1.ListFilesRequest]) (*connect.Response[surfacesv1.ListFilesResponse], error) {
	return nil, connect.NewError(connect.CodeUnimplemented, errors.New("This source has no storage to list."))
}

func (s *sourceService) TestSource(ctx context.Context, req *connect.Request[surfacesv1.TestSourceRequest]) (*connect.Response[surfacesv1.TestSourceResponse], error) {
	target, ok := req.Msg.GetTarget().(*surfacesv1.TestSourceRequest_Id)
	if !ok {
		return nil, connect.NewError(connect.CodeUnimplemented, errors.New("Only the project's own source can be tested."))
	}
	if err := checkSource(target.Id); err != nil {
		return nil, err
	}
	started := time.Now()
	out := &surfacesv1.TestSourceResponse{}
	// A database that cannot be reached still gets a report, not a failed call.
	unreachable := ""
	if err := s.db.sql.QueryRowContext(ctx, "SELECT version()").Scan(&out.EngineVersion); err != nil {
		unreachable = engineMessage(ctx, err)
	}
	// Each attached catalog is reached in turn, so a person can see which connection is broken.
	failed := 0
	for _, a := range s.db.attachments() {
		checkStarted := time.Now()
		check := &surfacesv1.SourceCheck{Name: a.name, Ok: true, Message: "Reachable"}
		var one sql.NullInt64
		err := s.db.sql.QueryRowContext(ctx, `SELECT 1 FROM information_schema.schemata WHERE catalog_name = ? LIMIT 1`, a.name).Scan(&one)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			check.Ok = false
			check.Message = engineMessage(ctx, err)
			failed++
		}
		check.ElapsedMs = uint64(time.Since(checkStarted).Milliseconds())
		out.Checks = append(out.Checks, check)
	}
	out.Ok = unreachable == "" && failed == 0
	switch {
	case unreachable != "" && failed == 0:
		out.Message = "The source could not be reached: " + unreachable
	case failed == 0:
		out.Message = "Connected"
	default:
		out.Message = fmt.Sprintf("%d of %d could not be reached", failed, len(out.Checks))
	}
	out.ElapsedMs = uint64(time.Since(started).Milliseconds())
	return connect.NewResponse(out), nil
}
