import type { KioskItemType } from "../../api/kiosk";
import { toAbsoluteUrl } from "../../utils/Assets";

// Tile colour per item type (from the kiosk prototype).
export const TYPE_COLORS: Record<KioskItemType, string> = {
  product: "#ffe6d2",
  location: "#d9f3e4",
  survey: "#f0e1ff",
  trivia: "#fff3c9",
};

export const resolveSrc = (src?: string | null) =>
  !src
    ? ""
    : /^(https?:)?\/\//i.test(src) || src.startsWith("data:")
      ? src
      : toAbsoluteUrl(src);
