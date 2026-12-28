import { Image } from "@surfaces-ui/components";
import { type DeckMediaProps, type DeckViewProps, DeckView as RuntimeDeckView } from "@surfaces-ui/runtime";
import { SurfaceImages, SurfaceTheme } from "./Surface.js";

/** A slide's picture as this library draws one: an `Image`, so only an address the host's resolver gave is loaded. */
function deckImage({ src, alt, fit }: DeckMediaProps) {
  return <Image src={src} alt={alt} fit={fit} />;
}

/**
 * `DeckView` from `@surfaces-ui/runtime`, with this library's components behind its slots: a slide's picture is an
 * `Image`, and the deck and each free slide are themed and resolve images as `SurfaceView` does here. A host that
 * passes `media`, `themeScope` or `imageScope` of its own still wins.
 */
export function DeckView(props: DeckViewProps) {
  return <RuntimeDeckView {...props} media={props.media ?? deckImage} themeScope={props.themeScope ?? SurfaceTheme} imageScope={props.imageScope ?? SurfaceImages} />;
}
