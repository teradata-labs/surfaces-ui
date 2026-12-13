/**
 * The locale every number and date in the components is written in, and the
 * words they show. Both are page-wide: one locale and one set of words per
 * page. A host sets them once, before the components render, with
 * `setLocale` and `setLabels` or the `SurfacesText` component.
 */

let current = "en-US";
const formats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Sets the locale (a BCP 47 tag such as "de-DE") for every number and date the
 * components write. Platform forms with an underscore ("en_US", as iOS and
 * Android write them) are accepted.
 */
export function setLocale(locale: string): void {
  // Throws a RangeError on a malformed tag here rather than on the next render.
  current = Intl.getCanonicalLocales(locale.replaceAll("_", "-"))[0] ?? "en-US";
}

/** The locale numbers and dates are written in. Defaults to "en-US". */
export function getLocale(): string {
  return current;
}

/** A number format in the current locale, kept for reuse. Call it when formatting, not once at load, so a later `setLocale` applies. */
export function numberFormat(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const key = `${current}|${JSON.stringify(options)}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(current, options);
    formats.set(key, format);
  }
  return format;
}

/** A date and time format in the current locale, kept for reuse. */
export function dateFormat(options: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormat {
  const key = `${current}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(current, options);
    dateFormats.set(key, format);
  }
  return format;
}

/**
 * Every word the data-display components show, in English. `{name}` marks a
 * value filled in when the words are shown. Replace any of them with
 * `setLabels`, for another language or plainer words.
 */
export const defaultLabels = {
  // Cell values
  "cell.null": "null",
  "cell.true": "true",
  "cell.false": "false",

  // DataGrid
  "grid.label": "Query result",
  "grid.sortAscending": "Sort ascending",
  "grid.sortDescending": "Sort descending",
  "grid.clearSorting": "Clear sorting",
  "grid.moveLeft": "Move left",
  "grid.moveRight": "Move right",
  "grid.hideColumn": "Hide column",
  "grid.pinColumn": "Pin column",
  "grid.unpinColumn": "Unpin column",
  "grid.pinned": "{name} pinned",
  "grid.unpinned": "{name} unpinned",
  "grid.viewValue": "View value",
  "grid.viewValueHint": "Space",
  "grid.viewRow": "View row",
  "grid.rowTitle": "Row {row}",
  "grid.tone.info": "Marked",
  "grid.tone.success": "Good",
  "grid.tone.warning": "Warning",
  "grid.tone.danger": "Problem",
  "grid.showAllColumns": "Show all columns",
  "grid.showAllColumnsHidden": "Show all columns ({count} hidden)",
  "grid.resetWidth": "Reset width",
  "grid.resetWidthHint": "Double-click edge",
  "grid.resetLayout": "Reset column layout",
  "grid.copyColumnName": "Copy column name",
  "grid.sqlCountValues": "SQL: count each value",
  "grid.sqlRange": "SQL: range and missing values",
  "grid.copyValue": "Copy value",
  "grid.copyRowJson": "Copy row as JSON",
  "grid.filterToValue": "Filter to this value",
  "grid.leaveValueOut": "Leave this value out",
  "grid.copied": "Copied {what}.",
  "grid.copiedCell": "the cell",
  "grid.copiedRow": "the row",
  "grid.copiedColumnName": "the column name",
  "grid.copiedSql": "the SQL",
  "code.copyFailed": "Could not copy: the browser did not allow it. The code is selected, so you can copy it yourself.",
  "grid.copyFailed": "Could not copy: the browser refused access to the clipboard.",
  "grid.movedLeft": "Moved {name} left.",
  "grid.movedRight": "Moved {name} right.",
  "grid.moved": "Moved {name}.",
  "grid.columnMenu": "{name} column",
  "grid.cellMenu": "{name} cell",
  "grid.activeCellMenu": "Cell",
  "grid.failed": "Query failed",
  "grid.loading": "Loading…",
  "grid.rows": "{count} rows",
  "grid.rowsOne": "{count} row",
  "grid.noRows": "No rows match.",
  "grid.showHidden": "Show {count} hidden columns",
  "grid.showHiddenOne": "Show {count} hidden column",
  "grid.elapsed": "{ms} ms",
  "grid.asOf": "As of {time}",
  "grid.runAgain": "Run again",
  "grid.previous": "Previous",
  "grid.next": "Next",
  "grid.page": "Page {page} of {pages}",

  // PivotTable
  "pivot.label": "Pivot table",
  "pivot.loading": "Loading…",
  "pivot.choose": "Choose rows or columns and a measure.",
  "pivot.empty": "No rows match.",
  "pivot.total": "Total",
  "pivot.all": "All",
  "pivot.none": "(none)",
  "pivot.truncated": "This pivot has more than {limit} cells, so some are missing. Add a filter or choose columns with fewer values.",
  "pivot.hiddenColumns": "Showing the first {shown} of {total} column values.",

  // Chart
  "chart.empty": "No data to chart.",
  "chart.chosen": "Chosen: {values}. Press a bar again to take it out.",
  "map.label": "{measure} by {region}",
  "map.count": "Rows",
  "map.noShapes": "There is no map called \"{map}\" here, so nothing can be drawn.",
  "map.empty": "Nothing to show on the map.",
  "map.asTable": "Show as table",
  "map.unmatched": "Not on this map, so not drawn: {names}.",
  "map.noValue": "Shapes with no value: {count}.",
  "dates.all": "All time",
  "dates.quarter": "This quarter",
  "dates.quick": "Quick ranges",
  "dates.custom": "Custom",
  "dates.format": "YYYY-MM-DD",
  "dates.pick": "Choose a day",
  "calendar.previous": "Previous month",
  "calendar.next": "Next month",
  "calendar.month": "Month",
  "calendar.year": "Year",
  "calendar.start": "first day of the range",
  "calendar.end": "last day of the range",
  "calendar.inside": "in the range",
  "dates.from": "From",
  "dates.to": "To",
  "dates.fromDay": "From {day}",
  "dates.untilDay": "Until {day}",
  "dates.badDate": "Enter a day as YYYY-MM-DD.",
  "dates.backwards": "The first day is after the last.",
  "tree.empty": "Nothing here yet.",
  "tree.open": "Open {name}",
  "tree.close": "Close {name}",
  "tree.loading": "Loading…",
  "tree.failed": "Could not load: {message}",
  "multiples.label": "{measure} by {by}",
  "multiples.panel": "{measure} by {x}, {panel}",
  "multiples.shared": "Every panel shares one scale, so heights compare across panels.",
  "multiples.own": "Each panel has its own scale: compare shapes, not heights.",
  "multiples.more": "The {count} largest values of {by} are shown; there are more.",
  "box.label": "Spread of {column}",
  "box.empty": "No numbers in {column} to show.",
  "box.min": "Least",
  "box.q1": "Lower quartile",
  "box.median": "Median",
  "box.q3": "Upper quartile",
  "box.max": "Greatest",
  "box.count": "Values",
  "box.more": "The {count} groups with the highest median are shown; there are more.",
  "correlation.label": "How the numbers move together",
  "correlation.empty": "Two or more number columns are needed to compare.",
  "correlation.self": "The same column",
  "correlation.none": "–",
  "correlation.cell": "{a} and {b}: {r}, {strength}",
  "correlation.strong": "strong",
  "correlation.moderate": "moderate",
  "correlation.weak": "weak",
  "correlation.noneWord": "none",
  "correlation.sample": "Worked out from a random sample of {count} rows. 1 means two columns rise together, −1 that one falls as the other rises.",
  "correlation.allRows": "Worked out from all {count} rows. 1 means two columns rise together, −1 that one falls as the other rises.",
  "correlation.left": "{count} more number columns were left out.",
  "compare.label": "What changed",
  "compare.summary": "{added} added, {removed} removed, {changed} changed, {same} the same.",
  "compare.change": "Change",
  "compare.added": "Added",
  "compare.removed": "Removed",
  "compare.changed": "Changed",
  "compare.same": "Same",
  "compare.was": "was",
  "compare.now": "now",
  "compare.none": "Nothing changed.",
  "compare.cut": "Only the first {count} rows of each side, in key order, were compared.",
  "compare.noKey": "Both sides need the key columns to match rows on; missing: {columns}.",
  "compare.newColumns": "New columns: {columns}.",
  "compare.goneColumns": "Columns no longer there: {columns}.",
  "freshness.updated": "Updated",
  "freshness.never": "No update recorded",
  "freshness.fresh": "on time (expected every {every})",
  "freshness.late": "late (expected every {every})",
  "freshness.stale": "stale (expected every {every})",
  "freshness.owners": "Owners",
  "freshness.ownerCount": "{name} and {count} more",
  "chart.references": "Marked on the chart: {list}.",
  "chart.band": "Expected range",
  "chart.bandOutsideName": "Outside the expected range",
  "chart.bandInside": "{band} is the shaded strip. Every point of {measure} is inside it.",
  "chart.bandOutside": "{band} is the shaded strip. Ringed, outside it ({count}): {list}.",
  "chart.bandOutsideMore": "{band} is the shaded strip. Ringed, outside it ({count}): {list}; and {more} more.",
  "chart.bandPoint": "{x} at {value}, expected {lower} to {upper}",
  "cohort.label": "{measure} by {cohort} and {period}",
  "cohort.rows": "Rows",
  "cohort.period": "Period",
  "cohort.periodHead": "{period} {at}",
  "cohort.size": "Start",
  "cohort.all": "All groups",
  "cohort.none": "–",
  "cohort.empty": "No groups to show.",
  "cohort.cell": "{cohort}, {period} {at}: {value} {measure}, {share} of where it started",
  "cohort.cellValue": "{cohort}, {period} {at}: {value} {measure}",
  "cohort.picked": "Chose {words}.",
  "cohort.reading": "Each cell is {measure} in that {period} as a share of the group's start. A stronger tint kept more.",
  "cohort.readingValue": "Each cell is {measure} in that {period}. A stronger tint is larger.",
  "cohort.moreCohorts": "The latest {count} groups are shown; there are more.",
  "cohort.morePeriods": "The first {count} of each group's {period}s after its start are shown; there are more.",
  "metricTree.share": "{share} of {parent}",
  "metricTree.show": "Show the {count} under {label}",
  "metricTree.hide": "Hide the {count} under {label}",
  "metricTree.opened": "Opened what is under {label}.",
  "metricTree.closed": "Closed what is under {label}.",
  "metricTree.pick": "{label}: {value}",
  "metricTree.picked": "Chose {label} ({value}).",
  "metric.up": "Up {change}",
  "metric.down": "Down {change}",
  "metric.same": "No change",
  "metric.against": "from {previous} {label}",
  "metric.noCompare": "Nothing to compare with {label}",
  "chart.missingX": "Rows with no {x} are not drawn{detail}.",
  "chart.description": "{type} chart of {measures} by {x}",
  "chart.coloursRepeat": "{count} series share {colours} colours, so some repeat. Filter, or split by a column with fewer values.",
  "chart.advice": "{message} Better: {instead}",
  "chart.sampleNote": "Showing a random sample of {count} rows.",
  "chart.firstNote": "Showing the first {count} points.",
  "chart.largestNote": "Showing the largest {count} points.",

  // RowList
  "rows.loading": "Loading…",
  "rows.empty": "Nothing to show.",
  "rows.more": "Show more",
  "rows.some": "Showing the first {count}.",
  "rows.full": "Showing the first {count}. Filter to find others.",

  // Metric, Sparkline, BulletGraph
  "metric.loading": "…",
  "metric.none": "–",
  "sparkline.summary": "{label}: {now} now, from {first}; low {low}, high {high} over {count} {grain}s.",
  "sparkline.empty": "{label}: no data.",
  "bullet.loading": "{label}: loading.",
  "bullet.empty": "{label}: no data.",
  "bullet.reading": "{label}: {value}{band}{target}.",
  "bullet.targetMet": "; target {target}, met",
  "bullet.targetNotMet": "; target {target}, not met",
  "bullet.target": "Target {target}",

  // FilterBar
  "filter.active": "Active filters",
  "filter.remove": "Remove filter {filter}",
  "filter.form": "Add a filter",
  "filter.column": "Column",
  "filter.comparison": "Comparison",
  "filter.value": "Value",
  "filter.typeOrPick": "Type or pick a value",
  "filter.add": "Add filter",
  "filter.quickRange": "Quick date range",
  "filter.quickRangeChoose": "Quick range…",
  "filter.range7d": "Last 7 days",
  "filter.range30d": "Last 30 days",
  "filter.range90d": "Last 90 days",
  "filter.range12m": "Last 12 months",
  "filter.rangeMonth": "This month",
  "filter.rangeYear": "This year",
  "filter.isEmpty": "is empty",
  "filter.isNotEmpty": "is not empty",
  "filter.contains": "contains",
  "filter.is": "is",
  "filter.isNot": "is not",
  "filter.startsWith": "starts with",
  "filter.endsWith": "ends with",
  "filter.enterWholeNumber": "Enter a whole number.",
  "filter.enterNumber": "Enter a number.",
  "filter.enterTrueFalse": "Enter true or false.",
  "filter.enterDate": "Enter a date like 2026-01-31.",
  "filter.enterValue": "Enter a value.",

  // QueryResult
  "result.views": "Result view",
  "result.tabTable": "Table",
  "result.tabChart": "Chart",
  "result.tabPivot": "Pivot",
  "result.stopExport": "Stop export",
  "result.downloadCsv": "Download CSV",
  "result.copySql": "Copy SQL",
  "result.cancelQuery": "Cancel query",
  "result.took": "Answered in {time}",
  "result.format": "Format",
  "result.formatColumn": "Column to format",
  "result.chooseColumn": "Choose a column…",
  "result.howToShow": "How to show {column}",
  "result.asItIs": "As it is",
  "result.formatNumber": "Number",
  "result.formatCompact": "Short number (1.2M)",
  "result.formatCurrency": "Currency",
  "result.formatPercent": "Percent",
  "result.formatText": "Plain text",
  "result.formatDate": "Date only",
  "result.formatDatetime": "Date and time",
  "result.preparing": "Preparing the file…",
  "result.rowsSoFar": "{count} rows so far…",
  "result.saved": "Saved {count} rows.",
  "result.savedTruncated": "Saved {count} rows. The server's row limit was reached, so the file is not the whole result.",
  "result.exportStopped": "Export stopped.",
  "result.sqlCopied": "SQL copied.",
  "result.copyNotAllowed": "Copying is not allowed here.",
  "result.sqlSent": "SQL sent to the engine",
  "result.plan": "How the engine will run it",
  "result.stored": "The query ran once and its result was kept, so sorting, filtering and paging read the kept rows instead of running it again.",
  "result.chooseChart": "Choose columns to chart.",
  "result.choosePivot": "Choose what goes in the rows and the values.",
  "result.chartType": "Type",
  "result.slices": "Slices",
  "result.xAxis": "X axis",
  "result.yAxis": "Y axis",
  "result.every": "Every",
  "result.bins": "Bins",
  "result.binsEach": "each value",
  "result.binsAbout": "about {count}",
  "result.splitBy": "Split by",
  "result.nothing": "nothing",
  "result.legend": "Legend",
  "result.automatic": "automatic",
  "result.legendHidden": "hidden",
  "result.stack": "Stack",
  "result.plotEachRow": "Plot each row",
  "result.series": "Series {number}",
  "result.of": "of",
  "result.drawnAs": "Drawn as",
  "result.drawnAsChart": "chart type ({type})",
  "result.scale": "Scale",
  "result.leftAxis": "left axis",
  "result.rightAxis": "right axis",
  "result.removeSeries": "Remove series {number}",
  "result.remove": "Remove",
  "result.addSeries": "Add series",
  "result.rows": "Rows",
  "result.columns": "Columns",
  "result.none": "none",
  "result.datesBy": "Dates by",
  "result.values": "Values",
  "result.sum": "sum",
  "result.avg": "average",
  "result.median": "median",
  "result.count": "count of rows",
  "result.countDistinct": "distinct count",
  "result.min": "minimum",
  "result.max": "maximum",
  "result.stddev": "standard deviation",
  "result.p90": "90th percentile",

  // Form
  "form.submit": "Submit",
  "form.choose": "Choose…",
  "form.required": "(required)",
  "form.time": "{label}, time",
  "form.zone": "{label}, time zone",
  "form.ownZone": "Your time: {zone}",
  "form.moment": "{moment} UTC",
  "time.pick": "Choose a time",
  "time.hour": "Hour",
  "time.minute": "Minute",
  "time.half": "Morning or afternoon",
  "time.am": "AM",
  "time.pm": "PM",
  "time.clock24": "24-hour clock",
  "time.format24": "HH:MM",
  "time.format12": "H:MM AM",
  "form.needsAttention": "Nothing was sent. {count} fields need attention.",
  "form.needsAttentionOne": "Nothing was sent. One field needs attention.",
  "form.sent": "Sent.",
  "form.notSaved": "The backend did not save it.",
  "form.saved": "Saved.",
  "form.couldNotSend": "Could not send: {error}",
  "form.sending": "Sending…",
  "form.connected": "Saved by the backend this page is connected to.",
  "form.notConnected": "Not connected to a backend: what you submit goes only to this page.",

  // StepFlow
  "flow.done": "Done",
  "flow.current": "In progress",
  "flow.waiting": "Waiting for you",
  "flow.pending": "Not started",
  "flow.failed": "Failed",
  "flow.skipped": "Skipped",
  "flow.count": "{done} of {total} done",

  // PlanReview
  "plan.riskLow": "Low risk",
  "plan.riskMedium": "Check this",
  "plan.riskHigh": "Changes or removes data",
  "plan.proposedBy": "Proposed by {who}. Nothing runs until you approve.",
  "plan.required": "Required",
  "plan.affects": "Affects: {what}",
  "plan.whatItWouldRun": "What it would run",
  "plan.approved": "Approved {count} of {total} steps.",
  "plan.rejected": "Rejected. Nothing was run.",
  "plan.decisionNote": " Note: {note}",
  "plan.noteLabel": "Note for the record (optional)",
  "plan.approve": "Approve {count} steps",
  "plan.approveOne": "Approve {count} step",
  "plan.reject": "Reject",

  // ActionReceipt
  "receipt.done": "Done",
  "receipt.partial": "Partly done",
  "receipt.none": "Nothing changed",
  "receipt.failed": "Failed",
  "receipt.ran": "Ran",
  "receipt.by": "by {who}",
  "receipt.approved": "Approved",
  "receipt.noApproval": "No one approved this.",
  "receipt.whatChanged": "What changed",
  "receipt.what": "What",
  "receipt.before": "Before",
  "receipt.after": "After",
  "receipt.whatRan": "What ran",
  "receipt.cannotUndo": "This cannot be undone from here.",
  "receipt.undoClosed": "It could be undone until {time}; that time has passed.",
  "receipt.undoUntil": "Can be undone until {time}.",
  "receipt.undoRequested": "Undo requested. You will be asked to confirm it.",

  // DataTable
  "table.selectPage": "Select every row on this page",
  "table.selectRow": "Select {name}",
  "table.empty": "Nothing to show.",
  "table.loading": "Loading…",
  "table.rowControls": "{name} actions",
  "table.actions": "Actions",
  "table.select": "Select",

  // SelectionBar
  "selection.label": "With the selected rows",
  "selection.count": "{count} selected",
  "selection.pageSelected": "All {count} on this page are selected.",
  "selection.selectAllMatching": "Select all {total} that match",
  "selection.allMatching": "All {total} that match are selected.",
  "selection.onlyPage": "Only this page",
  "selection.clear": "Clear",

  // Pagination
  "pages.label": "Pages",
  "pages.range": "{from}–{to} of {total}",
  "pages.previous": "Previous",
  "pages.next": "Next",

  // ConfirmDialog
  "confirm.confirm": "Confirm",
  "confirm.cancel": "Cancel",
  "confirm.typeWord": "Type “{word}” to go ahead",
  "confirm.reason": "Reason (optional)",
  "confirm.reasonRequired": "Reason (required)",
  "confirm.needWord": "Type “{word}” in the box first. Nothing has run.",
  "confirm.needReason": "Give a reason first. Nothing has run.",

  // Dialog, Notice, toasts
  "dialog.close": "Close",
  "notice.dismiss": "Dismiss",
  "toast.region": "Notifications",

  // Breadcrumbs, Avatar
  "breadcrumbs.label": "Breadcrumb",
  "breadcrumbs.switch": "Switch from {name}",
  "breadcrumbs.hidden": "Show {count} more levels",
  "avatar.more": "{count} more: {names}",

  // DataProfile
  "profile.label": "Column profile",
  "profile.loading": "Profiling the columns…",
  "profile.empty": "No rows to profile.",
  "profile.size": "{rows} rows, {columns} columns",
  "profile.left": "{count} more columns were not profiled.",
  "profile.column": "Column",
  "profile.filled": "Filled",
  "profile.filledShare": "{percent}% filled",
  "profile.distinct": "Distinct",
  "profile.range": "Range",
  "profile.median": "median {value}",
  "profile.distribution": "Distribution",
  "profile.noValues": "No values",
  "profile.oneValue": "Always {value}",
  "profile.unavailable": "Not available",
  "profile.histogram": "Most in {peak}; from {from} to {to}",
  "profile.quartiles": "Half the values are between {q1} and {q3}; median {median}",

  // QueryHistory, QueryParameters
  "history.label": "Query history",
  "history.search": "Search queries",
  "history.show": "Show",
  "history.all": "All",
  "history.saved": "Saved",
  "history.failed": "Failed",
  "history.running": "Running",
  "history.cancelled": "Cancelled",
  "history.today": "Today",
  "history.yesterday": "Yesterday",
  "history.undated": "Earlier",
  "history.empty": "No queries have been run yet.",
  "history.noMatch": "No queries match.",
  "history.count": "{count} queries",
  "history.rows": "{count} rows",
  "history.ms": "{value} ms",
  "history.seconds": "{value} s",
  "history.minutes": "{minutes} min {seconds} s",
  "history.runAgain": "Run again",
  "history.save": "Save query",
  "history.unsave": "Remove from saved",
  "history.remove": "Remove from history",
  "params.label": "Query parameters",
  "params.optional": "(optional)",
  "params.choose": "Choose…",
  "params.run": "Run",

  // PermissionPrompt
  "permission.allow": "Allow",
  "permission.deny": "Not now",

  // DiffView
  "diff.added": "{count} added",
  "diff.removed": "{count} removed",
  "diff.lineAdded": "Added:",
  "diff.lineRemoved": "Removed:",
  "diff.gap": "Unchanged lines left out",
  "diff.clipped": "More changes than shown here.",
  "run.working": "Working…",
  "run.you": "You",
  "run.reread": "Read it again",
  "run.continue": "Continue",
  "run.leftAlone": "Left alone",
  "run.andMore": "and {count} more",
  "run.changed": "Changed",
  "run.highRisk": "High risk",
  "run.irreversible": "Cannot be undone",
  "run.rows": "Rows it applies to",
  "run.operation": "Operation",
  "run.expires": "Ask again after {time}",

  // RecordForm
  "record.save": "Save",
  "record.saving": "Saving…",
  "record.saved": "Saved.",
  "record.edit": "Edit",
  "record.cancel": "Cancel",
  "record.unchanged": "Nothing has changed, so nothing was saved.",
  "record.notSaved": "Not saved: {count} fields need attention.",
  "record.notSavedOne": "Not saved: one field needs attention.",
  "record.problems": "There are {count} problems",
  "record.problemsOne": "There is a problem",
  "record.reading": "Reading the record…",
  "record.notFound": "This {label} was not found. It may have been removed.",
  "record.many": "More than one record has this key, so none is shown.",
  "record.unread": "The record could not be read.",
  "record.noOperation": "This form cannot be shown: the operation that saves it is not one this backend has.",
  "record.back": "Go back",
  "record.savedValue": "Saved now: {value}.",
  "record.leaveTitle": "Leave without saving?",
  "record.leaveBody": "Your changes to {what} have not been saved. If you leave, they are lost.",
  "record.leave": "Leave",
  "record.stay": "Stay",
  "record.yes": "Yes",
  "record.no": "No",

  // Combobox
  "combobox.loading": "Looking…",
  "combobox.none": "Nothing matches.",
  "combobox.count": "{count} suggestions",
  "combobox.countOne": "1 suggestion",

  // ReportBuilder
  "report.untitled": "Untitled",
  "report.untitledReport": "Untitled report",
  "report.title": "Report title",
  "report.tileTitle": "Title of {title}",
  "report.tileControls": "{title} controls",
  "report.mode": "Mode",
  "report.build": "Build",
  "report.view": "View",
  "report.builder": "Build a view",
  "report.body": "Report",
  "report.changing": "Changing “{title}”.",
  "report.leaveAsItWas": "Leave it as it was",
  "report.leftAsItWas": "Left as it was.",
  "report.updateView": "Update view",
  "report.addToReport": "Add to report",
  "report.maxViews": "A report holds at most {max} views.",
  "report.needMeasure": "Put a metric on “Measure” first: a view needs something to measure.",
  "report.emptyBuild": "Nothing on the report yet. Make a view above and press “Add to report”; each one you add appears here, and they all follow the same filters.",
  "report.emptyView": "This report has no views yet. Switch to Build to make one.",
} as const;

/** The name of one replaceable word or sentence. A name not in `defaultLabels` is a type error. */
export type LabelKey = keyof typeof defaultLabels;
/** Every label, by name. */
export type Labels = Record<LabelKey, string>;

let labels: Labels = { ...defaultLabels };

/** Replaces some of the words. Names not given keep their current text. */
export function setLabels(partial: Partial<Labels>): void {
  const next = { ...labels };
  for (const [key, text] of Object.entries(partial)) {
    if (typeof text === "string" && key in defaultLabels) next[key as LabelKey] = text;
  }
  labels = next;
}

/** Puts every word back to its English default. */
export function resetLabels(): void {
  labels = { ...defaultLabels };
}

/** The text for a label, with each `{name}` replaced by `vars.name`. A name with no value is left as written. */
export function label(key: LabelKey, vars?: Record<string, string | number>): string {
  const text = labels[key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}
