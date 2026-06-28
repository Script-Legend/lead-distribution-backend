import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, signToken } from "../middleware/auth";

export const authRouter = Router();

const credsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * Verify credentials and return a signed JWT to the *frontend*.
 * The frontend (not the browser, not this backend) puts the JWT in an
 * httpOnly cookie on its own origin.
 */
authRouter.post("/auth/check", async (req, res, next) => {
  try {
    const { email, password } = credsSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    const token = signToken({ id: user.id, email: user.email });
    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    next(err);
  }
});

/** Session check — frontend forwards the JWT; we echo the user. */
authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});
