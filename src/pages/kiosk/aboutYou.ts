import { buildProfilePayload } from "../../api";
import { PREFER_NOT_TO_SAY, type KioskAboutYou, type KioskConfig } from "../../api/kiosk";
import type { Flow } from "./kioskFlow";
import { AGE_MAX, AGE_MIN } from "./screens/AboutScreen";

// The config names the question `budget`; the answer goes in `budget_band`.
const WIRE_KEYS: Record<string, string> = { budget: "budget_band" };

// The "About you" answers of the visit, sent with every answer of it. Only
// values the config still offers; undefined when nothing was answered.
export const buildAboutYou = (config: KioskConfig, flow: Flow): KioskAboutYou | undefined => {
  if (!config.about_you.enabled) return undefined;
  const out: KioskAboutYou = { profile: buildProfilePayload(config.about_you.profile, flow.about) };
  let any = out.profile.length > 0;
  for (const b of config.about_you.builtins) {
    const v = flow.aboutBuiltin[b.key];
    if (!v) continue;
    if (b.kind === "number") {
      if (v === PREFER_NOT_TO_SAY) {
        if (!b.prefer_not_to_say) continue;
        out[`${b.key}_prefer_not_to_say`] = true;
        any = true;
        continue;
      }
      const n = Number(v);
      if (!Number.isInteger(n) || n < AGE_MIN || n > AGE_MAX) continue;
      out[b.key] = n;
    } else if (b.options.some((o) => o.value === v)) {
      out[WIRE_KEYS[b.key] ?? b.key] = v;
    } else continue;
    any = true;
  }
  return any ? out : undefined;
};
