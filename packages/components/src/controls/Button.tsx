import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode, type Ref, forwardRef } from "react";

interface ButtonOwnProps {
  /** What the button says. With `iconOnly` it is not drawn, and `label` names the button instead. */
  children?: ReactNode;
  /**
   * How much it asks for attention. "primary": the one thing a view is for, tinted with the accent (one or two a
   * view). "danger": something that takes away. "quiet": no fill until pointed at, for a row of small actions. The
   * default is a plain fill.
   */
  variant?: "default" | "primary" | "danger" | "quiet";
  /** "sm" for a dense row of controls. It still meets the least size to press. */
  size?: "sm" | "md";
  /** A picture before the words: an icon from `@surfaces-ui/icons`, or any small element. Never read aloud. */
  icon?: ReactNode;
  /** Draw only the icon. Give `label`: it is the button's name and its tooltip. */
  iconOnly?: boolean;
  /** The button's name where its words are not enough or are not drawn. */
  label?: string;
  /**
   * The action is running: the button says so to assistive technology and does not take another press, but keeps
   * focus (a disabled button would drop it).
   */
  busy?: boolean;
  /** As wide as what holds it. */
  fill?: boolean;
  className?: string;
}

export type ButtonProps = ButtonOwnProps &
  (
    | ({ href?: undefined } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonOwnProps>)
    | ({
        /** Somewhere to go: the button is drawn as a link (`<a>`), so it opens in a new tab and is announced as a link. */
        href: string;
      } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonOwnProps>)
  );

/**
 * A button: something a person does. Its words say what happens ("Save changes", never "OK"). With `href` it is a
 * link drawn as a button, for somewhere to go. A `type` is "button" unless given, so one inside a form does not
 * send the form by accident.
 */
export const Button = forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonProps>(function Button(props, ref) {
  const { children, variant = "default", size = "md", icon, iconOnly, label, busy, fill, className, ...rest } = props;
  const shared = {
    className: ["sf-button", "sf-btn", className].filter(Boolean).join(" "),
    "data-variant": variant === "default" ? undefined : variant,
    "data-size": size === "md" ? undefined : size,
    "data-icon-only": iconOnly || undefined,
    "data-fill": fill || undefined,
    "aria-label": label,
    title: iconOnly ? label : undefined,
    "aria-busy": busy || undefined,
  };
  const content = (
    <>
      {icon && (
        <span className="sf-btn-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {!iconOnly && children !== undefined && children !== null && <span className="sf-btn-text">{children}</span>}
    </>
  );
  if (rest.href !== undefined) {
    const { ...anchor } = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a ref={ref as Ref<HTMLAnchorElement>} {...shared} {...anchor}>
        {content}
      </a>
    );
  }
  const { onClick, type, "aria-disabled": ariaDisabled, ...button } = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  // Busy, or `aria-disabled` from the caller: shown and focusable, but a press does nothing. Never `disabled`.
  const off = busy || ariaDisabled === true || ariaDisabled === "true";
  return (
    <button
      ref={ref as Ref<HTMLButtonElement>}
      {...shared}
      {...button}
      type={type ?? "button"}
      aria-disabled={off || undefined}
      onClick={(event) => {
        // Busy or disabled: the press is taken but does nothing, and a submit button does not send its form again.
        if (off) event.preventDefault();
        else onClick?.(event);
      }}
    >
      {content}
    </button>
  );
});
