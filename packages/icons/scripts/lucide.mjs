// Which Lucide drawings the set uses, and what each one means here. The key is our name (by meaning, never by shape
// or source); the value is Lucide's file name in the pinned version. Grouped for the contact sheet.
export const LUCIDE = {
  actions: {
    add: "plus", subtract: "minus", remove: "trash-2", close: "x", confirm: "check", "confirm-all": "check-check",
    edit: "pencil", rename: "text-cursor-input", duplicate: "copy", undo: "undo-2", redo: "redo-2",
    save: "save", download: "download", upload: "upload", "export": "file-output", "import": "file-input", share: "share-2", send: "send",
    print: "printer", link: "link", "open-elsewhere": "external-link", refresh: "refresh-cw", reset: "rotate-ccw", 
    run: "play", pause: "pause", stop: "square", search: "search", filter: "funnel",
    sort: "arrow-up-down", "sort-ascending": "arrow-up-narrow-wide", "sort-descending": "arrow-down-wide-narrow",
    settings: "settings", adjust: "sliders-horizontal", more: "ellipsis", "more-below": "ellipsis-vertical", pin: "pin", 
    attach: "paperclip", archive: "archive", bookmark: "bookmark", favorite: "star", like: "thumbs-up", dislike: "thumbs-down", 
    "select-all": "square-check", move: "move", "drag-handle": "grip-vertical", 
    generate: "sparkles", test: "flask-conical", erase: "eraser", 
  },
  navigation: {
    menu: "menu", home: "house", back: "arrow-left", forward: "arrow-right", "move-up": "arrow-up", "move-down": "arrow-down",
    previous: "chevron-left", next: "chevron-right", expand: "chevron-down", collapse: "chevron-up", "expand-all": "chevrons-up-down", "collapse-all": "chevrons-down-up",
    first: "chevrons-left", last: "chevrons-right", "go-into": "corner-down-right", "zoom-in": "zoom-in", "zoom-out": "zoom-out", "fit-to-view": "scan",
    maximize: "maximize", minimize: "minimize", "show-sidebar": "panel-left-open", "hide-sidebar": "panel-left-close",
    "left-panel": "panel-left", "right-panel": "panel-right", "bottom-panel": "panel-bottom", "split-view": "columns-2", "grid-view": "layout-grid",
    "list-view": "list", dashboard: "layout-dashboard", wider: "move-horizontal", 
  },
  status: {
    success: "circle-check", failure: "circle-x", warning: "triangle-alert", error: "octagon-alert", info: "info", help: "circle-question-mark",
    loading: "loader-circle", pending: "circle-dashed", blocked: "ban", verified: "badge-check", notifications: "bell", 
    show: "eye", hide: "eye-off", lock: "lock", shield: "shield", protected: "shield-check", key: "key-round", 
    activity: "activity", bug: "bug", target: "target", trend: "trending-up", decline: "trending-down", power: "power",
  },
  people: {
    person: "user", people: "users", "add-person": "user-plus", "remove-person": "user-minus", "sign-in": "log-in", "sign-out": "log-out", organization: "building-2",
    chat: "message-square", comment: "message-square-text", conversations: "messages-square", agent: "bot", microphone: "mic", "read-aloud": "volume-2", 
    place: "map-pin", map: "map", review: "clipboard-check", tasks: "list-checks",
  },
  content: {
    file: "file", "text-file": "file-text", "code-file": "file-code", "new-file": "file-plus", folder: "folder", "open-folder": "folder-open", "new-folder": "folder-plus",
    image: "image", note: "sticky-note", book: "book-open", library: "library", calendar: "calendar", time: "clock", history: "history", schedule: "calendar-clock",
    tag: "tag", label: "type", bold: "bold", italic: "italic", 
    "align-left": "text-align-start", "align-right": "text-align-end", theme: "palette", light: "sun", dark: "moon", 
    layers: "layers", package: "package", plugin: "plug", 
  },
  data: {
    database: "database", "add-database": "database-plus", "search-database": "database-search", "load-data": "database-arrow-down", table: "table", columns: "columns-3", rows: "rows-3", column: "table-properties",
    spreadsheet: "sheet", server: "server", cloud: "cloud", compute: "cpu", code: "code", terminal: "terminal", query: "file-search", 
    formula: "square-function", measure: "sigma", number: "hash", percent: "percent", text: "case-sensitive", money: "dollar-sign", 
    branch: "git-branch", merge: "git-merge", compare: "git-compare", workflow: "workflow", model: "box", 
    "column-chart": "chart-column", "bar-chart": "chart-bar", "line-chart": "chart-line", "area-chart": "chart-area", "pie-chart": "chart-pie", "scatter-chart": "chart-scatter", "stacked-chart": "chart-column-stacked",
    gauge: "gauge", distribution: "chart-bell-curve", tree: "list-tree", flow: "waypoints", 
  },
};
