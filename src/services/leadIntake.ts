import { Lead } from "@prisma/client";
import { prisma } from "../prisma";
import { EligibleBroker, selectBroker } from "../lib/distribution";
import { brokerDayStartUtc, isBrokerOpen } from "../lib/time";
import { HttpError } from "../middleware/error";

export interface LeadInput {
  name: string;
  email: string;
  phone: string;
  ipAddress: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Count leads sent to a broker "today", in the broker's own timezone. */
async function sentTodayForBroker(brokerId: number, timezone: string): Promise<number> {
  const dayStart = brokerDayStartUtc(timezone);
  return prisma.lead.count({
    where: { brokerId, status: "sent", createdAt: { gte: dayStart } },
  });
}

/**
 * Full intake workflow (spec §10). Saves the lead first, then runs duplicate
 * check → distribution lookup → eligibility filter → deficit selection → assign.
 * Any unexpected error after save marks the lead `failed` (so the status is real
 * and visible) instead of throwing the request away.
 */
export async function intakeLead(formId: number, input: LeadInput): Promise<Lead> {
  const email = normalizeEmail(input.email);

  // 1 & 2. Save the lead first (status starts unsent).
  let lead = await prisma.lead.create({
    data: {
      name: input.name.trim(),
      email,
      phone: input.phone.trim(),
      ipAddress: input.ipAddress,
      formId,
      status: "unsent",
    },
  });

  try {
    // 3. Duplicate: was this email already assigned to a broker before?
    const prior = await prisma.lead.findFirst({
      where: { email, brokerId: { not: null }, id: { not: lead.id } },
    });

    // Link to the single distribution (if any) so the lead shows in its detail.
    const distribution = await prisma.distribution.findFirst({
      include: { brokers: { include: { broker: true } } },
    });
    const distributionId = distribution?.id ?? null;

    if (prior) {
      return prisma.lead.update({
        where: { id: lead.id },
        data: { status: "duplicate", distributionId },
      });
    }

    // 4. No distribution → unsent.
    if (!distribution) {
      return prisma.lead.update({
        where: { id: lead.id },
        data: { status: "unsent", distributionId: null },
      });
    }

    // 5. Build the eligible set, and the distribution-wide "sent today" total.
    //
    // totalSentToday is summed over PARTICIPATING brokers (active in the
    // distribution AND active broker), each counted in its own timezone — a
    // broker that is capped/closed *now* still contributed leads earlier today,
    // so its volume must count toward everyone's target share. Candidates are
    // the participating brokers that are also open, under cap, and have a
    // positive percentage (a 0% share means "send none").
    let totalSentToday = 0;
    const eligible: EligibleBroker[] = [];
    for (const db of distribution.brokers) {
      const b = db.broker;
      if (!db.active || !b.active) continue; // participating?
      const sentToday = await sentTodayForBroker(b.id, b.timezone);
      totalSentToday += sentToday;
      if (db.percentage <= 0) continue; // 0% share -> never receives
      if (!isBrokerOpen(b)) continue; // open now, in its tz + working day
      if (b.dailyCap > 0 && sentToday >= b.dailyCap) continue; // under cap
      eligible.push({ id: b.id, percentage: db.percentage, sentToday });
    }

    // 6 & 7. Pick the broker with the highest deficit, using the
    // distribution-wide total (not just the eligible subset).
    const chosen = selectBroker(eligible, totalSentToday);

    // 8 & 9. Assign + sent, or unsent if none available.
    if (chosen) {
      return prisma.lead.update({
        where: { id: lead.id },
        data: { status: "sent", brokerId: chosen.id, distributionId },
      });
    }
    return prisma.lead.update({
      where: { id: lead.id },
      data: { status: "unsent", distributionId },
    });
  } catch (err) {
    console.error("Lead intake failed:", err);
    // Mark failed (best-effort) so the status is visible, and link the
    // distribution if one exists so the failed lead shows in its detail too.
    try {
      const dist = await prisma.distribution.findFirst({ select: { id: true } });
      lead = await prisma.lead.update({
        where: { id: lead.id },
        data: { status: "failed", distributionId: dist?.id ?? null },
      });
    } catch {
      /* swallow — original error is more useful */
    }
    return lead;
  }
}

/**
 * Manual assign (admin override, spec §10.10). Assigns an unsent lead to a chosen
 * broker even if capped/closed/inactive — the admin decision wins. Refuses to
 * assign a duplicate lead.
 */
export async function manualAssign(leadId: number, brokerId: number): Promise<Lead> {
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw new HttpError(404, "Lead not found");
  if (lead.status === "duplicate") {
    throw new HttpError(400, "Duplicate leads cannot be assigned to a broker.");
  }
  if (lead.status === "sent") {
    throw new HttpError(400, "This lead is already assigned to a broker.");
  }
  // Allowed: unsent (the spec's case) and failed (a retry of a failed intake).
  const broker = await prisma.broker.findUnique({ where: { id: brokerId } });
  if (!broker) throw new HttpError(404, "Broker not found");

  return prisma.lead.update({
    where: { id: leadId },
    data: { status: "sent", brokerId, distributionId: lead.distributionId },
  });
}
