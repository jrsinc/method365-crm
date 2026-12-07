import { all } from "@/lib/db";
import { assignLocation } from "@/lib/actions/check-in-location";
import { Button, Select } from "../ui";

export type LocationOption = { id: string; name: string };
export const activeWorkLocations = () =>
  all<LocationOption>("SELECT id, name FROM hr_locations WHERE deactivated_at IS NULL ORDER BY name");

/** Each person's check-in location (blank = any), by user id. */
export function checkInLocations(): Map<string, string | null> {
  const rows = all<{ user_id: string; location_id: string | null }>(
    "SELECT user_id, location_id FROM hr_employees WHERE user_id IS NOT NULL AND deactivated_at IS NULL ORDER BY created_at DESC");
  return new Map(rows.map((r) => [r.user_id, r.location_id]));
}

/** Pick where one person may check in and save it (asks for the password). */
export function LocationAssign({ userId, name, current, locations, returnTo }: {
  userId: string; name: string; current: string | null; locations: LocationOption[]; returnTo: string;
}) {
  if (!locations.length) return <span className="text-xs text-ink-3">No work locations yet</span>;
  return (
    <form action={assignLocation} data-confirm-password={`Enter your password to change where ${name} checks in.`} className="flex items-center gap-2">
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="return" value={returnTo} />
      <Select name="location_id" defaultValue={current ?? ""} aria-label={`Check-in location for ${name}`} className="w-48">
        <option value="">Any work location</option>
        {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </Select>
      <Button type="submit" size="sm">Save</Button>
    </form>
  );
}
