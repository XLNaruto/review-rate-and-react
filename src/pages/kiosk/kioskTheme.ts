import type { KioskItemType } from "../../api/kiosk";
import { toAbsoluteUrl } from "../../utils/Assets";

// Tile colour per item type (from the kiosk prototype).
export const TYPE_COLORS: Record<KioskItemType, string> = {
  PRODUCT: "#ffe6d2",
  SERVICE: "#dbe7ff",
  SPACE: "#d9f3e4",
  SURVEY: "#f0e1ff",
  TRIVIA: "#fff3c9",
};

export const resolveSrc = (src?: string | null) =>
  !src
    ? ""
    : /^(https?:)?\/\//i.test(src) || src.startsWith("data:")
      ? src
      : toAbsoluteUrl(src);
