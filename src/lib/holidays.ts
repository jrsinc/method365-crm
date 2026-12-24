import "server-only";
import { all, get } from "./db";

/**
 * Holidays by country. Each holiday is for one country (USA, India) or for all countries; each work location has a
 * country. A person gets the holidays of their work location's country (HR details → Work location) plus the
 * all-country ones. Someone with no work location yet gets only the all-country holidays.
 */

import { ALL_COUNTRIES } from "./hrm-config";
export { ALL_COUNTRIES, COUNTRIES, HOLIDAY_COUNTRY_OPTIONS } from "./hrm-config";
export const COUNTRY_CODE: Record<string, string> = { USA: "US", India: "IN" };

/** Weekly days off by country (0 = Sunday, 6 = Saturday): India works Monday to Saturday; everyone else Monday to Friday. */
export const weeklyOff = (country: string | null | undefined): number[] => (country === "India" ? [0] : [0, 6]);
/** Is this date (YYYY-MM-DD) a weekly day off in that country? Holidays are separate. */
export const isWeeklyOff = (day: string, country: string | null | undefined) => weeklyOff(country).includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** Works out the country from an address: India, or the USA (by name or a US state and ZIP code). */
export function countryFromAddress(address: string | null | undefined): string | null {
  const a = String(address ?? "");
  if (/\b(india|bharat)\b/i.test(a)) return "India";
  if (/\b(usa|u\.s\.a?\.?|united states|america)\b/i.test(a) || /,\s*[A-Z]{2}\s+\d{5}(-\d{4})?\b/.test(a)) return "USA";
  return null;
}

/** A holiday applies to everyone when it has no country or "All countries". */
const isAll = (c: string | null | undefined) => !c || c === ALL_COUNTRIES;
export const appliesTo = (holidayCountry: string | null | undefined, personCountry: string | null | undefined) =>
  isAll(holidayCountry) || holidayCountry === personCountry;

/** SQL condition (with one parameter: the person's country, or "") for holidays that apply to them. */
export const appliesSql = (alias = "") => `(${alias}country IS NULL OR ${alias}country IN ('', '${ALL_COUNTRIES}') OR ${alias}country = ?)`;

/** The country of a person's work location, or null when they have none. */
export function userCountry(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return get<{ country: string | null }>(
    `SELECT l.country FROM hr_employees e JOIN hr_locations l ON l.id = e.location_id
      WHERE e.user_id = ? AND e.deactivated_at IS NULL ORDER BY e.updated_at DESC LIMIT 1`, userId)?.country ?? null;
}

/** Country by person, for a list of people. */
export function userCountries(userIds: string[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  if (!userIds.length) return out;
  for (const r of all<{ user_id: string; country: string | null }>(
    `SELECT e.user_id, l.country FROM hr_employees e JOIN hr_locations l ON l.id = e.location_id
      WHERE e.deactivated_at IS NULL AND e.user_id IN (${userIds.map(() => "?").join(",")})`, ...userIds)) out.set(r.user_id, r.country);
  return out;
}

/** The holiday dates that apply to a country (null: only the all-country ones), from a date, optionally to one. */
export function holidayDates(country: string | null, from: string, to?: string): Set<string> {
  return new Set(all<{ date: string }>(
    `SELECT date FROM hr_holidays WHERE deactivated_at IS NULL AND date >= ?${to ? " AND date <= ?" : ""} AND ${appliesSql()}`,
    ...(to ? [from, to] : [from]), country ?? "").map((h) => h.date));
}
