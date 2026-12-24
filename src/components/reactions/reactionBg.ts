import type { CSSProperties } from "react";

/**
 * Style for a reaction's circle, used with the `reaction-bg` class (index.css):
 * light mode shows the API's `background_color`, dark mode the same dark grey
 * for every reaction. A CSS variable, not `backgroundColor`, so the dark-mode
 * rule can override it.
 */
export const reactionBgStyle = (color?: string | null): CSSProperties =>
  ({ "--reaction-bg": color || "transparent" }) as CSSProperties;
