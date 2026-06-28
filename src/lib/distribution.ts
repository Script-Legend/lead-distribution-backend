/**
 * The distribution engine — PURE logic, no DB, no time. Unit-tested against the
 * spec's worked example (§7). The caller (services/leadIntake.ts) is responsible
 * for building the eligible-broker set (active, in-distribution, under cap, open
 * now, within working days) and counting each broker's "sent today" in that
 * broker's own timezone.
 */

export interface EligibleBroker {
  id: number;
  percentage: number;
  /** Leads already sent to this broker "today", measured in the broker's tz. */
  sentToday: number;
}

export interface BrokerDeficit extends EligibleBroker {
  targetAfterLead: number;
  deficit: number;
}

// Floats: treat deficits within this distance as equal, then apply tie-breaks.
const EPSILON = 1e-9;

/**
 * targetAfterLead = (totalSentToday + 1) * percentage / 100
 * deficit         = targetAfterLead - sentToday
 */
export function computeDeficits(
  brokers: EligibleBroker[],
  totalSentToday?: number
): BrokerDeficit[] {
  // The caller passes totalSentToday = the distribution-wide "sent today" total
  // (summed over participating brokers, each in its own timezone). When omitted,
  // we fall back to the sum of the candidate list — enough for unit tests where
  // all brokers are eligible.
  const total =
    totalSentToday ?? brokers.reduce((sum, b) => sum + b.sentToday, 0);

  return brokers.map((b) => {
    const targetAfterLead = ((total + 1) * b.percentage) / 100;
    return { ...b, targetAfterLead, deficit: targetAfterLead - b.sentToday };
  });
}

/**
 * Select the next broker: highest deficit wins. Tie-break: fewer sent today,
 * then lowest id (stable). Returns null when there are no eligible brokers.
 */
export function selectBroker(
  brokers: EligibleBroker[],
  totalSentToday?: number
): EligibleBroker | null {
  if (brokers.length === 0) return null;

  const scored = computeDeficits(brokers, totalSentToday);

  let best: BrokerDeficit | null = null;
  for (const cand of scored) {
    if (best === null) {
      best = cand;
      continue;
    }
    const diff = cand.deficit - best.deficit;
    if (diff > EPSILON) {
      best = cand; // strictly higher deficit
    } else if (Math.abs(diff) <= EPSILON) {
      // tie-break 1: fewer sent today
      if (cand.sentToday < best.sentToday) best = cand;
      // tie-break 2: lowest id (stable, deterministic)
      else if (cand.sentToday === best.sentToday && cand.id < best.id) best = cand;
    }
  }

  return best;
}
