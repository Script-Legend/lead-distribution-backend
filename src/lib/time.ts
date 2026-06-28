import { DateTime } from "luxon";

/** True if `tz` is a valid IANA timezone (e.g. "Asia/Manila"). */
export function isValidTimezone(tz: string): boolean {
  return DateTime.now().setZone(tz).isValid;
}

/** True if `value` is "HH:mm" in 00:00..23:59. */
export function isValidHHmm(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Parse "1,2,3" -> [1,2,3] (luxon weekday: 1=Mon..7=Sun). Throws on bad input. */
export function parseWorkingDays(csv: string): number[] {
  const days = csv
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => Number(d));
  if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    throw new Error("workingDays must be a CSV of numbers 1..7");
  }
  return Array.from(new Set(days));
}

/**
 * The start of the broker's *local* "today", returned as a JS Date in UTC.
 * Used to count "sent today" against the broker's own timezone — not the
 * server's midnight.
 */
export function brokerDayStartUtc(timezone: string, now: DateTime = DateTime.utc()): Date {
  return now.setZone(timezone).startOf("day").toUTC().toJSDate();
}

/**
 * Is the broker open right now in its own timezone?
 * Convention: working day AND opening <= now < closing (inclusive open,
 * exclusive close). Same-day windows only (opening < closing); overnight
 * shifts are intentionally unsupported for this exam.
 */
export function isBrokerOpen(
  broker: { timezone: string; openingTime: string; closingTime: string; workingDays: string },
  now: DateTime = DateTime.utc()
): boolean {
  const local = now.setZone(broker.timezone);
  if (!local.isValid) return false;

  const days = parseWorkingDays(broker.workingDays);
  if (!days.includes(local.weekday)) return false;

  const current = local.hour * 60 + local.minute;
  const [oh, om] = broker.openingTime.split(":").map(Number);
  const [ch, cm] = broker.closingTime.split(":").map(Number);
  const open = oh * 60 + om;
  const close = ch * 60 + cm;

  return current >= open && current < close;
}
