import express from "express";
import cors from "cors";
import { env } from "./env";
import { authRouter } from "./routes/auth";
import { brokersRouter } from "./routes/brokers";
import { formRouter } from "./routes/form";
import { distributionRouter } from "./routes/distribution";
import { leadsRouter } from "./routes/leads";
import { publicRouter } from "./routes/public";
import { errorHandler, notFound } from "./middleware/error";

const app = express();

// The backend sits behind the frontend; trust one proxy hop for req.ip.
app.set("trust proxy", 1);
app.use(cors()); // backend is internal-only; the frontend calls it server-side
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use(authRouter);
app.use("/brokers", brokersRouter);
app.use("/form", formRouter);
app.use("/distribution", distributionRouter);
app.use("/leads", leadsRouter);
app.use("/public", publicRouter);

app.use(notFound);
app.use(errorHandler);

app.listen(env.PORT, env.HOST, () => {
  console.log(`Backend listening on http://${env.HOST}:${env.PORT}`);
});
