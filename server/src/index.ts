import cors from "cors";
import express from "express";
import pino from "pino";
import type { HealthResponse } from "@vendorgraph/shared";
import { loadEnv } from "./config/env.js";
import { getPrisma } from "./db/prisma.js";
import { createIntegrationsRouter } from "./http/routes/integrations.js";

const env = loadEnv();
const logger = pino({ level: env.LOG_LEVEL });

const app = express();
app.use(cors({ origin: env.WEB_ORIGIN }));
app.use(express.json());

app.get("/api/health", async (_req, res) => {
  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;
    const payload: HealthResponse = { status: "ok", db: "ok" };
    res.json(payload);
  } catch (err) {
    logger.error({ err }, "Database health check failed");
    const payload: HealthResponse = { status: "error", db: "error" };
    res.status(503).json(payload);
  }
});

app.use("/api/integrations", createIntegrationsRouter());

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, webOrigin: env.WEB_ORIGIN },
    "VendorGraph server listening",
  );
});
