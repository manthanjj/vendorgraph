import cors from "cors";
import express, { type Express } from "express";
import pino from "pino";
import type { HealthResponse } from "@vendorgraph/shared";
import { loadEnv } from "./config/env.js";
import { getPrisma } from "./db/prisma.js";
import { SessionRunner } from "./engine/session-runner.js";
import { type Executor, getExecutor } from "./executor/executor.js";
import type { ScrapingdogClient } from "./integrations/scrapingdog/client.js";
import { errorHandler } from "./http/middleware/errors.js";
import { createArtifactsRouter } from "./http/routes/artifacts.js";
import { createIntegrationsRouter } from "./http/routes/integrations.js";
import { createResearchRouter } from "./http/routes/research.js";
import { createVendorGraphRouter } from "./http/routes/vendorgraph.js";
import { InvestigationRunner } from "./modules/vendorgraph/investigation/runner.js";

export interface AppDeps {
  runner?: SessionRunner;
  executor?: Executor;
  vgRunner?: InvestigationRunner;
  scrapingdogClient?: ScrapingdogClient;
}

export function createApp(deps: AppDeps = {}): Express {
  const env = loadEnv();
  const logger = pino({ level: env.LOG_LEVEL });
  const runner = deps.runner ?? new SessionRunner();
  const executor = deps.executor ?? getExecutor();
  const vgRunner = deps.vgRunner ?? new InvestigationRunner(undefined, executor);

  const app = express();
  // Behind Render/Vercel proxies: use the real client IP for rate limiting.
  app.set("trust proxy", 1);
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

  app.use(
    "/api/integrations",
    createIntegrationsRouter(executor, deps.scrapingdogClient),
  );
  app.use("/api/research", createResearchRouter(runner));
  app.use("/api/vendorgraph", createVendorGraphRouter(vgRunner));
  app.use("/api/artifacts", createArtifactsRouter(vgRunner.store));
  app.use(errorHandler);

  return app;
}
