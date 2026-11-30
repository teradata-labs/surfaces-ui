import { Icon, type IconDrawing, iconFrame } from "@surfaces-ui/icons";

/**
 * One icon of a set that is sized by its class: a drawing from the shared set, or one path of the set's own. Either
 * way the frame (grid, caps, colour, line weight) is the shared set's, so the two cannot differ in weight.
 */
export function OutlineIcon({ className, drawing }: { className: string; drawing: string | IconDrawing }) {
  if (typeof drawing !== "string") return <Icon icon={drawing} className={className} width={undefined} height={undefined} />;
  return (
    <svg className={className} {...iconFrame} aria-hidden="true">
      <path d={drawing} />
    </svg>
  );
}
