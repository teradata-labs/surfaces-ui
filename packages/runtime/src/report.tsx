import { type Catalog, type ReportBlock, type ReportDocument, reportFigureSurface, reportOutline, upgradeReport } from "@surfaces-ui/document";
import { type ComponentType, type HTMLAttributes, type ReactNode, useMemo } from "react";
import { type ComponentRenderer, ImageResolverScope, SurfaceView, type SurfaceViewProps, useImageResolver } from "./Surface.js";

/** What a host's way of drawing a block of text is given: the words, as Markdown. */
export interface ReportTextProps {
  text: string;
}

export interface ReportViewProps extends Pick<SurfaceViewProps, "themeScope" | "imageScope" | "resolveImage" | "onAction"> {
  report: ReportDocument;
  /** The catalog of its figures. */
  catalog: Catalog;
  /** How each component of a figure is drawn. */
  renderers: Record<string, ComponentRenderer>;
  /**
   * Draws a block of text. With none, its paragraphs as plain paragraphs, the marks of Markdown left as written; a
   * host with a Markdown component passes it here.
   */
  text?: ComponentType<ReportTextProps>;
  /**
   * Draws around each block, given the block and what would have been drawn for it: an editor's mark of what is
   * selected, and its place to type. A report being read passes none.
   */
  block?(block: ReportBlock, drawn: ReactNode): ReactNode;
  /** More props for a block's own box: an editor's handlers and its mark of what is selected. */
  blockProps?(block: ReportBlock): HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  /** When the report's numbers were read, as an ISO date: said under its title ("Data as of 3 Dec 2026"). */
  dataAsOf?: string;
  className?: string;
}

function PlainText({ text }: ReportTextProps) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .filter((paragraph) => paragraph.trim())
        .map((paragraph, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs have no id of their own; their place is what names them.
          <p key={index}>{paragraph.trim()}</p>
        ))}
    </>
  );
}

/** Words as a CSS string, for what a sheet's margin says. */
const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]+/g, " ")}"`;

/** The sheets a report is printed on, by name, as CSS knows them. */
const SHEETS = { a4: "A4", letter: "letter" } as const;

/**
 * The rule that sets a report's sheets when it is printed: their size and margins, the header and footer in the
 * margins of each, and its number. Written for one report, since the words in a margin can only be said in CSS.
 */
export function reportPageRule(report: Pick<ReportDocument, "paper" | "look">): string {
  const look = report.look ?? {};
  const boxes = [
    look.header ? `@top-left { content: ${quoted(look.header)}; }` : "",
    look.footer ? `@bottom-left { content: ${quoted(look.footer)}; }` : "",
    look.numbers ? '@bottom-right { content: counter(page) " of " counter(pages); }' : "",
  ].join(" ");
  return `@page sf-report { size: ${SHEETS[report.paper ?? "a4"]}; margin: 22mm 20mm; font: 9pt system-ui, sans-serif; color: #555; ${boxes} }`;
}

/**
 * Draws a report: its title, its contents where it asks for them, and its blocks in reading order, each figure a
 * `SurfaceView` of its component. It flows to the width it has, and when the page is printed it is set on sheets:
 * a heading stays with what follows it, a figure is not cut in two, a break starts a new sheet, and each sheet
 * carries the report's header, footer and number. That is how a report becomes a PDF with no server.
 *
 * It writes class names and no CSS but the one rule for the sheets: the styles are in
 * `@surfaces-ui/components/styles.css`.
 */
export function ReportView({ report: given, catalog, renderers, text: Text = PlainText, block: around, blockProps, dataAsOf, className, themeScope: ThemeScope, imageScope, resolveImage, onAction }: ReportViewProps) {
  const report = useMemo(() => upgradeReport(given), [given]);
  const outline = reportOutline(report);
  const asOf = dataAsOf && !Number.isNaN(Date.parse(dataAsOf)) ? `Data as of ${new Date(dataAsOf).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const byline = [report.author, report.date, asOf].filter(Boolean).join(" · ");

  const draw = (block: ReportBlock): ReactNode => {
    if (block.kind === "heading") {
      // The report's title is the one h1: its headings start under it.
      const Tag = `h${(block.level ?? 1) + 1}` as "h2" | "h3" | "h4";
      return (
        <Tag id={block.id} className="sf-report-heading" data-level={block.level ?? 1}>
          {block.text}
        </Tag>
      );
    }
    if (block.kind === "text")
      return (
        <div className="sf-report-text">
          <Text text={block.text} />
        </div>
      );
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a rule cannot take focus; it only marks where a page ends.
    if (block.kind === "break") return <hr className="sf-report-break" aria-hidden="true" />;
    return (
      <figure className="sf-report-figure sf-container" data-width={block.width ?? "full"}>
        <SurfaceView surface={reportFigureSurface(report, block.component)} catalog={catalog} renderers={renderers} onAction={onAction} resolveImage={resolveImage} themeScope={ThemeScope} imageScope={imageScope} />
        {block.caption ? <figcaption>{block.caption}</figcaption> : null}
      </figure>
    );
  };

  const drawn = (
    <article className={className ? `sf-report ${className}` : "sf-report"} data-paper={report.paper ?? "a4"} aria-label={report.title}>
      <style>{reportPageRule(report)}</style>
      <header className="sf-report-head">
        <h1 className="sf-report-title">{report.title}</h1>
        {report.subtitle ? <p className="sf-report-subtitle">{report.subtitle}</p> : null}
        {byline ? <p className="sf-report-byline">{byline}</p> : null}
      </header>
      {report.look?.contents && outline.length > 0 ? (
        <nav className="sf-report-contents" aria-label="Contents">
          <ol>
            {outline.map((item) => (
              <li key={item.id} data-level={item.level}>
                <a href={`#${item.id}`}>{item.text}</a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <ReportImages resolve={resolveImage} scope={imageScope}>
        <div className="sf-report-body">
          {report.blocks.map((block) => (
            <div key={block.id} {...blockProps?.(block)} className="sf-report-block" data-kind={block.kind} data-block={block.id}>
              {around ? around(block, draw(block)) : draw(block)}
            </div>
          ))}
        </div>
      </ReportImages>
    </article>
  );
  return ThemeScope && report.theme ? <ThemeScope request={report.theme}>{drawn}</ThemeScope> : drawn;
}

/** Hands the report's resolver to what a host's text draws (a picture in its Markdown), as a deck hands its own to its slides. */
function ReportImages({ resolve, scope: Scope, children }: { resolve: ReportViewProps["resolveImage"]; scope: ReportViewProps["imageScope"]; children: ReactNode }) {
  const above = useImageResolver();
  const picked = resolve ?? above;
  return <ImageResolverScope resolve={picked}>{Scope && picked ? <Scope resolve={picked}>{children}</Scope> : children}</ImageResolverScope>;
}
