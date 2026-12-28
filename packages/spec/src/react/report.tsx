import { Markdown } from "@surfaces-ui/components";
import { type ReportTextProps, type ReportViewProps, ReportView as RuntimeReportView } from "@surfaces-ui/runtime";
import { SurfaceImages, SurfaceTheme } from "./Surface.js";

/** A block of a report's text as this library draws Markdown. Its headings start under the report's own. */
function reportText({ text }: ReportTextProps) {
  return <Markdown text={text} headingStart={4} />;
}

/**
 * `ReportView` from `@surfaces-ui/runtime`, with this library's components behind its slots: text is drawn as
 * Markdown, and the report and each figure are themed and resolve images as `SurfaceView` does here. A host that
 * passes `text`, `themeScope` or `imageScope` of its own still wins.
 */
export function ReportView(props: ReportViewProps) {
  return <RuntimeReportView {...props} text={props.text ?? reportText} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />;
}
