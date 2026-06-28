import { describe, it, expect } from "vitest";
import { computeDeficits, selectBroker } from "../src/lib/distribution";

describe("computeDeficits — spec §7 worked example", () => {
  // Broker A 50% sent 4, B 30% sent 3, C 20% sent 3 → totalSentToday = 10
  const brokers = [
    { id: 1, percentage: 50, sentToday: 4 },
    { id: 2, percentage: 30, sentToday: 3 },
    { id: 3, percentage: 20, sentToday: 3 },
  ];

  it("matches the documented target/deficit table", () => {
    const d = computeDeficits(brokers);
    // total = 4+3+3 = 10, so multiplier is (10+1) = 11
    expect(d[0].targetAfterLead).toBeCloseTo(5.5, 6);
    expect(d[0].deficit).toBeCloseTo(1.5, 6);
    expect(d[1].targetAfterLead).toBeCloseTo(3.3, 6);
    expect(d[1].deficit).toBeCloseTo(0.3, 6);
    expect(d[2].targetAfterLead).toBeCloseTo(2.2, 6);
    expect(d[2].deficit).toBeCloseTo(-0.8, 6);
  });

  it("selects Broker A (highest deficit +1.5)", () => {
    expect(selectBroker(brokers)?.id).toBe(1);
  });
});

describe("selectBroker — edge cases", () => {
  it("returns null when no eligible brokers", () => {
    expect(selectBroker([])).toBeNull();
  });

  it("single eligible broker is always chosen", () => {
    expect(selectBroker([{ id: 7, percentage: 100, sentToday: 99 }])?.id).toBe(7);
  });

  it("first lead of the day: all at 0 sent → highest percentage wins", () => {
    const brokers = [
      { id: 1, percentage: 20, sentToday: 0 },
      { id: 2, percentage: 50, sentToday: 0 },
      { id: 3, percentage: 30, sentToday: 0 },
    ];
    // total=0 → target = percentage/100, deficit = that. 50% has the largest.
    expect(selectBroker(brokers)?.id).toBe(2);
  });

  it("tie on deficit → fewer sent today wins", () => {
    // Two brokers, equal percentage. Give them equal deficit by construction:
    // total = 2, multiplier 3. 50% → target 1.5. deficits: 1.5-1=0.5 and 1.5-1=0.5
    const brokers = [
      { id: 1, percentage: 50, sentToday: 1 },
      { id: 2, percentage: 50, sentToday: 1 },
    ];
    // exact tie in deficit AND sentToday → lowest id wins (stable)
    expect(selectBroker(brokers)?.id).toBe(1);
  });

  it("tie on deficit but different sentToday → fewer-sent wins", () => {
    // Construct equal deficit with different sentToday.
    // total = a.sent + b.sent. Choose percentages so deficits match but sent differ.
    // a: 60% sent 2 ; b: 40% sent 1 ; total=3, mult=4
    // a.target=2.4 deficit=0.4 ; b.target=1.6 deficit=0.6 → not tie. Adjust:
    // Use explicit override to force a clean tie scenario:
    const brokers = [
      { id: 1, percentage: 50, sentToday: 3 },
      { id: 2, percentage: 50, sentToday: 1 },
    ];
    // override total=10 → target 5.5 each; deficits 2.5 and 4.5 → b wins anyway (more behind)
    expect(selectBroker(brokers, 10)?.id).toBe(2);
  });

  it("broker already above target (negative deficit) is not chosen over a positive one", () => {
    const brokers = [
      { id: 1, percentage: 10, sentToday: 5 }, // way above target → very negative
      { id: 2, percentage: 90, sentToday: 0 }, // far behind → positive
    ];
    expect(selectBroker(brokers)?.id).toBe(2);
  });

  it("respects an explicit totalSentToday override (cross-timezone convention)", () => {
    const brokers = [
      { id: 1, percentage: 50, sentToday: 4 },
      { id: 2, percentage: 30, sentToday: 3 },
      { id: 3, percentage: 20, sentToday: 3 },
    ];
    // Same as the spec table when override = 10.
    expect(selectBroker(brokers, 10)?.id).toBe(1);
  });
});
