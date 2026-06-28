import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/error";
import { isValidHHmm, isValidTimezone, parseWorkingDays } from "../lib/time";

export const brokersRouter = Router();

const brokerSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  active: z.boolean().default(true),
  dailyCap: z.number().int().min(0).default(0),
  timezone: z.string().refine(isValidTimezone, "invalid IANA timezone"),
  openingTime: z.string().refine(isValidHHmm, "openingTime must be HH:mm"),
  closingTime: z.string().refine(isValidHHmm, "closingTime must be HH:mm"),
  workingDays: z
    .string()
    .refine((v) => {
      try {
        parseWorkingDays(v);
        return true;
      } catch {
        return false;
      }
    }, "workingDays must be a CSV of 1..7"),
});

function assertOpenBeforeClose(openingTime: string, closingTime: string) {
  if (openingTime >= closingTime) {
    throw new HttpError(400, "openingTime must be earlier than closingTime (no overnight shifts)");
  }
}

brokersRouter.use(requireAuth);

// List
brokersRouter.get("/", async (_req, res, next) => {
  try {
    const brokers = await prisma.broker.findMany({ orderBy: { id: "asc" } });
    res.json(brokers);
  } catch (err) {
    next(err);
  }
});

// Read one
brokersRouter.get("/:id", async (req, res, next) => {
  try {
    const broker = await prisma.broker.findUnique({ where: { id: Number(req.params.id) } });
    if (!broker) throw new HttpError(404, "Broker not found");
    res.json(broker);
  } catch (err) {
    next(err);
  }
});

// Broker leads view (§13): all leads received by this broker.
brokersRouter.get("/:id/leads", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const broker = await prisma.broker.findUnique({ where: { id } });
    if (!broker) throw new HttpError(404, "Broker not found");
    const leads = await prisma.lead.findMany({
      where: { brokerId: id },
      include: { form: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    res.json({ broker, leads });
  } catch (err) {
    next(err);
  }
});

// Create
brokersRouter.post("/", async (req, res, next) => {
  try {
    const data = brokerSchema.parse(req.body);
    assertOpenBeforeClose(data.openingTime, data.closingTime);
    const broker = await prisma.broker.create({ data });
    res.status(201).json(broker);
  } catch (err) {
    next(err);
  }
});

// Update
brokersRouter.put("/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const data = brokerSchema.parse(req.body);
    assertOpenBeforeClose(data.openingTime, data.closingTime);
    const existing = await prisma.broker.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Broker not found");
    const broker = await prisma.broker.update({ where: { id }, data });
    res.json(broker);
  } catch (err) {
    next(err);
  }
});

// Delete. Refuse if the broker has received leads — the FK would SET NULL and
// orphan those "sent" leads (lost history, inconsistent state). Deactivate
// instead to take it out of rotation while keeping its records.
brokersRouter.delete("/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.broker.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Broker not found");

    const leadCount = await prisma.lead.count({ where: { brokerId: id } });
    if (leadCount > 0) {
      throw new HttpError(
        409,
        "Cannot delete a broker that has received leads. Set it inactive instead."
      );
    }

    await prisma.broker.delete({ where: { id } });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
