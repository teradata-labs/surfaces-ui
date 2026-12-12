import { type ReactNode, useEffect, useState } from "react";
import { label as text } from "../locale/locale.js";

/** A person (or a team, a service) as an avatar draws them. */
export interface AvatarPerson {
  /** Their name: read aloud, shown as a tooltip, and the source of the initials. */
  name: string;
  /** Their picture. Without one, or if it fails to load, the initials are drawn. */
  src?: string;
}

export interface AvatarProps extends AvatarPerson {
  /** "sm" beside a line of text, "md" (the default) in a list row, "lg" at the head of a profile. */
  size?: "sm" | "md" | "lg";
  /** A circle for a person (the default), a rounded square for a team, a service or an agent. */
  shape?: "circle" | "square";
  /** The name is written beside the avatar already, so it is not read twice. */
  decorative?: boolean;
  /** Drawn in place of the initials when there is no picture: an icon for an agent or a service account. */
  children?: ReactNode;
  className?: string;
}

/** Up to two letters for a name: the first of its first and last words. Counts by whole characters, not code units. */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  const first = (word: string | undefined) => (word === undefined ? "" : (Array.from(word.replace(/^[^\p{L}\p{N}]+/u, ""))[0] ?? ""));
  const letters = words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0]);
  return letters.toLocaleUpperCase();
}

/** One of the avatar's fills for a name, the same every time, so a person keeps their colour down a list. */
export function avatarTint(name: string, tints = 6): number {
  let hash = 0;
  for (const character of name.trim().toLocaleLowerCase()) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return (hash % tints) + 1;
}

/**
 * Who something belongs to or came from, at a glance: a table's owner, the person who certified it, who ran a
 * query, who is speaking in a thread. Their picture, or their initials on a tint that is theirs wherever they
 * appear. It is an image named by the person (`role="img"`); where the name is written beside it, pass
 * `decorative` so it is not read twice. Several people who share one thing go in an `AvatarGroup`.
 */
export function Avatar({ name, src, size = "md", shape = "circle", decorative, children, className }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const picture = src !== undefined && src !== "" && !failed;
  return (
    <span
      className={["sf-avatar", className].filter(Boolean).join(" ")}
      data-size={size}
      data-shape={shape}
      data-tint={picture ? undefined : avatarTint(name)}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      title={decorative ? undefined : name}
    >
      {picture ? <img className="sf-avatar-image" src={src} alt="" onError={() => setFailed(true)} /> : (children ?? <span className="sf-avatar-initials">{initials(name)}</span>)}
    </span>
  );
}

export interface AvatarGroupProps {
  /** What the people share, for assistive technology: "Owners", "People viewing this page". */
  label: string;
  people: AvatarPerson[];
  /** The most avatars drawn; the rest are counted in a "+3" after them, and named in its tooltip. Defaults to 4. */
  max?: number;
  size?: AvatarProps["size"];
  className?: string;
}

/**
 * Several people who share one thing, as avatars that overlap: a table's owners, who is looking at a page. A list,
 * so each person is read by name; those past `max` are counted in a last item that names them.
 */
export function AvatarGroup({ label, people, max = 4, size = "md", className }: AvatarGroupProps) {
  const shown = people.length > max ? people.slice(0, Math.max(1, max - 1)) : people;
  const rest = people.slice(shown.length);
  return (
    <ul className={["sf-avatar-group", className].filter(Boolean).join(" ")} aria-label={label} data-size={size}>
      {shown.map((person, index) => (
        <li key={`${person.name}-${index}`} className="sf-avatar-group-item">
          <Avatar {...person} size={size} />
        </li>
      ))}
      {rest.length > 0 && (
        <li className="sf-avatar-group-item">
          <span className="sf-avatar sf-avatar-more" data-size={size} data-shape="circle" role="img" aria-label={text("avatar.more", { count: rest.length, names: rest.map((person) => person.name).join(", ") })} title={rest.map((person) => person.name).join(", ")}>
            <span className="sf-avatar-initials">+{rest.length}</span>
          </span>
        </li>
      )}
    </ul>
  );
}
