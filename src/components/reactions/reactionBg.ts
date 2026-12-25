import type { CSSProperties } from "react";

/**
 * Style for a reaction's circle, used with the `reaction-bg` class (index.css):
 * the API's `background_color`, the same in light and dark mode.
 */
export const reactionBgStyle = (color?: string | null): CSSProperties =>
  ({ "--reaction-bg": color || "transparent" }) as CSSProperties;
