import { SideNav } from "@surfaces-ui/components";
import { type AppNavProps, type AppViewProps, AppView as RuntimeAppView } from "@surfaces-ui/runtime";
import { SurfaceImages, SurfaceTheme } from "./Surface.js";

/** The app's navigation as this library draws it: a `SideNav` with the app's title above and the host's footer below. */
function sideNav({ title, items, current, go, footer }: AppNavProps) {
  return <SideNav label={title} header={<span className="sf-app-title">{title}</span>} groups={[{ items: items.map((item) => ({ id: item.to, label: item.label })) }]} current={current} onSelect={(to) => go(to)} footer={footer} />;
}

/**
 * `AppView` from `@surfaces-ui/runtime`, with this library's components behind its slots: the navigation is a
 * `SideNav`, and each page is themed and resolves images as `SurfaceView` does here. A host that passes `nav`,
 * `themeScope` or `imageScope` of its own still wins.
 */
export function AppView(props: AppViewProps) {
  return <RuntimeAppView {...props} nav={props.nav ?? sideNav} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />;
}
