import { all } from "@/lib/db";
import { assignLocation } from "@/lib/actions/check-in-location";
import { ANYWHERE, ANYWHERE_LABEL } from "@/lib/hrm-config";
import { Button, Select } from "../ui";

export type LocationOption = { id: string; name: string };
export const activeWorkLocations = () =>
  all<LocationOption>("SELECT id, name FROM hr_locations WHERE deactivated_at IS NULL ORDER BY name");

/** Each person's check-in choice by user id: a location id, "anywhere", or null for any work location. */
export function checkInLocations(): Map<string, string | null> {
  const rows = all<{ user_id: string; location_id: string | null; checkin_anywhere: number }>(
    "SELECT user_id, location_id, checkin_anywhere FROM hr_employees WHERE user_id IS NOT NULL AND deactivated_at IS NULL ORDER BY created_at DESC");
  return new Map(rows.map((r) => [r.user_id, r.checkin_anywhere ? ANYWHERE : r.location_id]));
}

/** Pick where one person may check in and save it (asks for the password). Only a Super Admin (canAnywhere) gets "Anywhere". */
export function LocationAssign({ userId, name, current, locations, returnTo, canAnywhere = false }: {
  userId: string; name: string; current: string | null; locations: LocationOption[]; returnTo: string; canAnywhere?: boolean;
}) {
  if (current === ANYWHERE && !canAnywhere) return <span className="text-sm text-ink-2">Anywhere <span className="text-xs text-ink-3">(set by a Super Admin)</span></span>;
  if (!locations.length && !canAnywhere) return <span className="text-xs text-ink-3">No work locations yet</span>;
  return (
    <form action={assignLocation} data-confirm-password={`Enter your password to change where ${name} checks in.`} className="flex items-center gap-2">
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="return" value={returnTo} />
      <Select name="location_id" defaultValue={current ?? ""} aria-label={`Check-in location for ${name}`} className="w-48">
        <option value="">Any work location</option>
        {canAnywhere && <option value={ANYWHERE}>{ANYWHERE_LABEL}</option>}
        {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </Select>
      <Button type="submit" size="sm">Save</Button>
    </form>
  );
}
