// Stands in for the components that read from a backend of their own, which a plain page cannot be
// given: @surfaces-ui/components' alert/Alerts.js (AlertList, AlertEditor) and
// lineage/ColumnLineageView.js. The page script draws a notice in their place (LEFT_OUT in
// index.tsx), so nothing here is ever drawn; it only keeps their code out of the bundle.
// ColumnLineage, which is handed its tables and links, stays.
export const ALERT_AGGREGATES: readonly string[] = [];
export const useOptionalAlerts = (): undefined => undefined;
export const useOptionalLineage = (): undefined => undefined;
export const AlertList = (): null => null;
export const AlertEditor = (): null => null;
export const ColumnLineageView = (): null => null;
