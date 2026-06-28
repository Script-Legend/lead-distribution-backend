import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import { createForm, getForm } from "../services/singletons";

export const formRouter = Router();
formRouter.use(requireAuth);

// Reserved because the frontend has admin/static routes at these paths; a form
// slug matching one would be shadowed and its public page unreachable.
const RESERVED_SLUGS = new Set([
  "login",
  "logout",
  "dashboard",
  "brokers",
  "form",
  "distribution",
  "leads",
  "api",
  "_next",
]);

const formSchema = z.object({
  name: z.string().trim().min(1, "name is required"),
  slug: z
    .string()
    .trim()
    .min(1, "slug is required")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase letters, numbers, and dashes")
    .refine((s) => !RESERVED_SLUGS.has(s), "that slug is reserved, please choose another"),
});

// Get the single form (or null).
formRouter.get("/", async (_req, res, next) => {
  try {
    res.json(await getForm());
  } catch (err) {
    next(err);
  }
});

// Create the one form (guarded — only one allowed).
formRouter.post("/", async (req, res, next) => {
  try {
    const { name, slug } = formSchema.parse(req.body);
    const form = await createForm(name, slug);
    res.status(201).json(form);
  } catch (err) {
    next(err);
  }
});
