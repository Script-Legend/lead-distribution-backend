import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth } from "../middleware/auth";
import { HttpError } from "../middleware/error";
import { createDistribution, getDistribution } from "../services/singletons";

export const distributionRouter = Router();
distributionRouter.use(requireAuth);

const createSchema = z.object({
  brokerIds: z.array(z.number().int()).default([]),
});

const patchSchema = z.object({
  percentage: z.number().min(0).max(100).optional(),
  active: z.boolean().optional(),
});

// Distribution detail: the distribution, its brokers, and every lead through it.
distributionRouter.get("/", async (_req, res, next) => {
  try {
    const distribution = await getDistribution();
    if (!distribution) return res.json(null);

    const leads = await prisma.lead.findMany({
      where: { distributionId: distribution.id },
      include: { broker: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    res.json({ ...distribution, leads });
  } catch (err) {
    next(err);
  }
});

// Create the one distribution (auto-linked to the form). 400 with the required
// message if no form exists yet.
distributionRouter.post("/", async (req, res, next) => {
  try {
    const { brokerIds } = createSchema.parse(req.body);
    const distribution = await createDistribution(brokerIds);
    res.status(201).json(distribution);
  } catch (err) {
    next(err);
  }
});

// Update a broker's settings inside the distribution (percentage / active).
distributionRouter.patch("/brokers/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const data = patchSchema.parse(req.body);
    if (data.percentage === undefined && data.active === undefined) {
      throw new HttpError(400, "Nothing to update");
    }
    const existing = await prisma.distributionBroker.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Distribution broker not found");

    const updated = await prisma.distributionBroker.update({
      where: { id },
      data,
      include: { broker: true },
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});
