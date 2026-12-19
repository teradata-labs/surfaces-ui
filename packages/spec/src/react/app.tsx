import { NavBar, SideNav } from "@surfaces-ui/components";
import { siteCatalog } from "../site.js";
import { type AppNavProps, type AppViewProps, AppView as RuntimeAppView } from "@surfaces-ui/runtime";
import { SurfaceImages, SurfaceTheme } from "./Surface.js";
import { useLeaveConfirm, useRecordReader } from "./records.js";
import { OperationReceipt, componentMatchingQuery, operationDigest, useOperationConfirm } from "./operations.js";

/** The app's navigation as this library draws it: a `SideNav` with the app's title above and the host's footer below. */
function sideNav({ title, items, current, go, footer }: AppNavProps) {
  return <SideNav label={title} header={<span className="sf-app-title">{title}</span>} groups={[{ items: items.map((item) => ({ id: item.to, label: item.label })) }]} current={current} onSelect={(to) => go(to)} footer={footer} />;
}

/** A site's navigation: a `NavBar` across the top, its items straight on the bar, with the title as its brand. */
function topNav({ title, items, current, go, footer }: AppNavProps) {
  return <NavBar label={title} brand={title} groups={[{ items: items.map((item) => ({ id: item.to, label: item.label })) }]} current={current} onSelect={(to) => go(to)} actions={footer} />;
}

/**
 * `AppView` from `@surfaces-ui/runtime`, with this library's components behind its slots: the navigation is a
 * `SideNav`, or a `NavBar` across the top for an app of the site catalog (a website), and each page is themed and
 * resolves images as `SurfaceView` does here. Given `operations`, an approval is asked for with `ConfirmDialog` (its
 * digest checked with `approvalDigest` first), a partial run shows an `ActionReceipt`, and `matching` is read from
 * this library's data components. A page's `record` is read through the `DataSource` above, and leaving unsaved
 * changes is asked about with `ConfirmDialog`. A host that passes `nav`, `themeScope`, `imageScope`, `confirm`,
 * `digest`, `receipt`, `matchingQuery`, `readRecord` or `leave` of its own still wins.
 */
export function AppView(props: AppViewProps) {
  const site = props.app.catalogId === siteCatalog.id;
  const asking = useOperationConfirm();
  const leaving = useLeaveConfirm();
  const readRecord = useRecordReader();
  return (
    <>
      <RuntimeAppView
        {...props}
        nav={props.nav ?? (site ? topNav : sideNav)}
        className={site ? ["sf-app-site", props.className].filter(Boolean).join(" ") : props.className}
        themeScope={props.themeScope ?? SurfaceTheme}
        imageScope={props.imageScope ?? SurfaceImages}
        confirm={props.confirm ?? asking.confirm}
        digest={props.digest ?? operationDigest}
        receipt={props.receipt ?? ((receipt) => <OperationReceipt {...receipt} />)}
        matchingQuery={props.matchingQuery ?? componentMatchingQuery}
        readRecord={props.readRecord ?? readRecord}
        leave={props.leave ?? leaving.leave}
      />
      {props.confirm ? null : asking.element}
      {props.leave ? null : leaving.element}
    </>
  );
}
