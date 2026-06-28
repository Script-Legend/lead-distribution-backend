import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth } from "../middleware/auth";
import { manualAssign } from "../services/leadIntake";

export const leadsRouter = Router();
leadsRouter.use(requireAuth);

// All leads (Leads page).
leadsRouter.get("/", async (_req, res, next) => {
  try {
    const leads = await prisma.lead.findMany({
      include: {
        broker: { select: { id: true, name: true } },
        form: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(leads);
  } catch (err) {
    next(err);
  }
});

const assignSchema = z.object({ brokerId: z.number().int() });

// Manual assign an unsent lead to a broker (admin override).
leadsRouter.post("/:id/assign", async (req, res, next) => {
  try {
    const { brokerId } = assignSchema.parse(req.body);
    const lead = await manualAssign(Number(req.params.id), brokerId);
    res.json(lead);
  } catch (err) {
    next(err);
  }
});
