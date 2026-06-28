import { describe, it, expect } from "vitest";
import { DateTime } from "luxon";
import {
  isBrokerOpen,
  isValidHHmm,
  isValidTimezone,
  parseWorkingDays,
  brokerDayStartUtc,
} from "../src/lib/time";

const MANILA = {
  timezone: "Asia/Manila", // UTC+8, no DST
  openingTime: "09:00",
  closingTime: "18:00",
  workingDays: "1,2,3,4,5", // Mon–Fri
};

// A fixed reference moment so tests are deterministic.
// 2026-06-15 is a Monday.
const at = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });

describe("validators", () => {
  it("accepts valid IANA timezones, rejects junk", () => {
    expect(isValidTimezone("Asia/Manila")).toBe(true);
    expect(isValidTimezone("America/New_York")).toBe(true);
    expect(isValidTimezone("Mars/Phobos")).toBe(false);
  });

  it("validates HH:mm", () => {
    expect(isValidHHmm("09:00")).toBe(true);
    expect(isValidHHmm("23:59")).toBe(true);
    expect(isValidHHmm("24:00")).toBe(false);
    expect(isValidHHmm("9:00")).toBe(false);
  });

  it("parses working days and rejects out-of-range", () => {
    expect(parseWorkingDays("1,2,3")).toEqual([1, 2, 3]);
    expect(parseWorkingDays(" 5 , 1 ,5")).toEqual([5, 1]); // dedup + trim
    expect(() => parseWorkingDays("8")).toThrow();
    expect(() => parseWorkingDays("")).toThrow();
  });
});

describe("isBrokerOpen — Asia/Manila 09:00–18:00 Mon–Fri", () => {
  it("open midday on a weekday", () => {
    // Monday 2026-06-15, 12:00 Manila = 04:00 UTC
    expect(isBrokerOpen(MANILA, at("2026-06-15T04:00:00"))).toBe(true);
  });

  it("closed before opening", () => {
    // Monday 08:59 Manila = 00:59 UTC
    expect(isBrokerOpen(MANILA, at("2026-06-15T00:59:00"))).toBe(false);
  });

  it("inclusive open: exactly 09:00 is open", () => {
    // Monday 09:00 Manila = 01:00 UTC
    expect(isBrokerOpen(MANILA, at("2026-06-15T01:00:00"))).toBe(true);
  });

  it("exclusive close: exactly 18:00 is closed", () => {
    // Monday 18:00 Manila = 10:00 UTC
    expect(isBrokerOpen(MANILA, at("2026-06-15T10:00:00"))).toBe(false);
  });

  it("closed on a non-working day (Saturday)", () => {
    // Saturday 2026-06-20, 12:00 Manila = 04:00 UTC
    expect(isBrokerOpen(MANILA, at("2026-06-20T04:00:00"))).toBe(false);
  });

  it("uses the broker's own timezone, not the server's", () => {
    // 2026-06-15T20:00Z is Mon 04:00 (next day Tue) in Manila? 20:00Z+8h = 04:00 Tue.
    // Tue 04:00 Manila is before opening → closed, even though UTC looks like Monday evening.
    expect(isBrokerOpen(MANILA, at("2026-06-15T20:00:00"))).toBe(false);
  });
});

describe("brokerDayStartUtc", () => {
  it("returns the UTC instant of the broker's local midnight", () => {
    // Manila is UTC+8, so local midnight 2026-06-15 00:00 = 2026-06-14 16:00 UTC
    const start = brokerDayStartUtc("Asia/Manila", at("2026-06-15T04:00:00"));
    expect(start.toISOString()).toBe("2026-06-14T16:00:00.000Z");
  });
});
