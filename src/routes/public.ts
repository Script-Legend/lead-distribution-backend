import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireInternalKey } from "../middleware/auth";
import { HttpError } from "../middleware/error";
import { intakeLead } from "../services/leadIntake";

export const publicRouter = Router();

const submitSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("A valid email is required"),
  phone: z.string().trim().min(1, "Phone is required"),
  // The frontend captures the real visitor IP and forwards it explicitly,
  // because this backend only ever sees the frontend's address.
  ipAddress: z.string().trim().min(1).default("unknown"),
});

/** Look up a public form by slug (frontend renders its name / 404s unknowns). */
publicRouter.get("/forms/:slug", requireInternalKey, async (req, res, next) => {
  try {
    const form = await prisma.form.findUnique({
      where: { slug: req.params.slug },
      select: { name: true, slug: true },
    });
    if (!form) throw new HttpError(404, "Form not found");
    res.json(form);
  } catch (err) {
    next(err);
  }
});

/**
 * Public lead submission. Guarded by the internal key so only the frontend may
 * post a forwarded IP. The frontend resolves :slug and relays here.
 */
publicRouter.post("/forms/:slug/submit", requireInternalKey, async (req, res, next) => {
  try {
    const form = await prisma.form.findUnique({ where: { slug: req.params.slug } });
    if (!form) throw new HttpError(404, "Form not found");

    const input = submitSchema.parse(req.body);
    const lead = await intakeLead(form.id, input);
    res.status(201).json({ status: lead.status });
  } catch (err) {
    next(err);
  }
});
