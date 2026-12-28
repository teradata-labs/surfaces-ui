import { Button, Select, TextField } from "@surfaces-ui/components";
import { checkedTheme } from "@surfaces-ui/document";
import { THEME_REQUEST_FIELDS, type Theme, type ThemeRequest } from "@surfaces-ui/tokens";
import { useEffect, useMemo, useState } from "react";

export interface DocumentThemeProps {
  /** The document's theme as it is. None: it is drawn in the look of the page around it. */
  theme: ThemeRequest | undefined;
  /** Called with the whole theme after a change that makes sense; with nothing when the last part is taken away. */
  onChange(theme: ThemeRequest | undefined): void;
  /** The host's own themes (a brand's, say), offered by name ahead of the built-in ones. */
  themes?: readonly Theme[];
}

const FONT_NAMES: Record<string, string> = { system: "Sans serif", rounded: "Rounded", serif: "Serif", mono: "Monospaced" };

/**
 * The look of a whole deck or report, for a person to choose: one of the themes, an accent colour and a typeface.
 * The rest of a theme request (display face, chart tone, radius) is kept as it is and left to whoever writes the
 * document. A colour a theme would refuse (not a colour) is said under the box and not applied. One too faint for a
 * background is applied, and the box says which colour is used in its place.
 */
export function DocumentTheme({ theme, onChange, themes = [] }: DocumentThemeProps) {
  const [accent, setAccent] = useState(theme?.accent ?? "");
  const [problem, setProblem] = useState<string>();
  // Someone else changed it (an undo, the host's agent): the box shows what the document holds.
  useEffect(() => {
    setAccent(theme?.accent ?? "");
    setProblem(undefined);
  }, [theme?.accent]);
  // An accent the theme had to move to be seen: kept as typed, and said for as long as the document holds it.
  const themeKey = JSON.stringify(theme ?? null);
  const moved = useMemo(() => (theme?.accent ? checkedTheme(theme, themes).adjusted?.[0] : undefined), [themeKey, themes]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (change: Partial<ThemeRequest>) => {
    const checked = checkedTheme({ ...theme, ...change }, themes);
    if (checked.problems.length > 0) return checked.problems[0];
    onChange(checked.theme);
    return undefined;
  };
  const typed = (value: string) => {
    setAccent(value);
    const colour = value.trim();
    // Half a colour is not yet a mistake: say nothing until it could be one.
    if (colour !== "" && !/^#?[0-9a-f]{6}$/i.test(colour)) return setProblem(colour.replace("#", "").length >= 6 ? "A colour is # and six digits or letters A to F, like #E4572E." : undefined);
    setProblem(set({ accent: colour === "" ? undefined : colour.startsWith("#") ? colour : `#${colour}` }));
  };
  return (
    <fieldset className="sf-deck-editor-parts">
      <legend>Look</legend>
      <Select
        label="Theme"
        value={theme?.preset ?? ""}
        onChange={(preset) => set({ preset: preset || undefined })}
        options={[{ value: "", label: "The page's own" }, ...[...themes.map((each) => each.name), ...THEME_REQUEST_FIELDS.presets.filter((preset) => !themes.some((each) => each.name === preset))].map((preset) => ({ value: preset, label: preset }))]}
      />
      <TextField label="Accent colour" help={moved ?? "Your own colour for labels and marks, like #E4572E. Empty, the theme's."} value={accent} onChange={typed} {...(problem ? { error: problem } : {})} />
      <Select
        label="Typeface"
        value={theme?.font ?? ""}
        onChange={(font) => set({ font: (font || undefined) as ThemeRequest["font"] })}
        options={[{ value: "", label: "The theme's own" }, ...THEME_REQUEST_FIELDS.fonts.map((font) => ({ value: font, label: FONT_NAMES[font] ?? font }))]}
      />
      {theme ? (
        <Button size="sm" onClick={() => onChange(undefined)}>
          Back to the page's look
        </Button>
      ) : null}
    </fieldset>
  );
}
