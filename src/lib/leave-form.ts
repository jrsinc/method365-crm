import { WFH } from "./config";
import type { Field } from "./resources";

const HOME_FIELDS = ["home_address", "home_lat", "home_lng"];

/** Link to the separate "Apply for work from home" form (same table as leave, type fixed to Work from home). */
export const WFH_NEW_HREF = "/leave-requests/new?wfh=1";

/**
 * Leave requests and work from home requests share one table but have separate forms:
 * - leave form: the leave types without "Work from home", and no home fields;
 * - work from home form: no leave type to choose (sent as a hidden value) and the home address + pin.
 */
export function leaveFormFields(fields: Field[], wfh: boolean): Field[] {
  if (wfh) return fields.filter((f) => f.name !== "leave_type").map((f) =>
    f.name === "half_day" ? { ...f, help: "Half a day at home: From and To are the same day." }
      : f.name === "days" ? { ...f, label: "Days at home", help: "Left blank, it's counted for you: working days from From to To (Monday to Saturday in India, Monday to Friday elsewhere), not counting holidays." }
      : f.name === "reason" ? { ...f, label: "Reason / work plan" }
      : f);
  return fields.filter((f) => !HOME_FIELDS.includes(f.name))
    .map((f) => (f.name === "leave_type" ? { ...f, options: (f.options ?? []).filter((o) => o !== WFH) } : f));
}

/** The leave form's dropdown choices (built-in + added) without "Work from home": that has its own form. */
export function leaveFormOptions<T extends { picklists?: Record<string, string[]> }>(opts: T): T {
  const p = opts.picklists?.leave_type;
  return p ? { ...opts, picklists: { ...opts.picklists, leave_type: p.filter((o) => o !== WFH) } } : opts;
}
