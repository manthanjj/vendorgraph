import { Router } from "express";
import rateLimit from "express-rate-limit";
import { CreateInvestigationRequestSchema } from "@vendorgraph/shared";
import { InvestigationRunner } from "../../modules/vendorgraph/investigation/runner.js";
import { sendApiError } from "../middleware/errors.js";

export function createVendorGraphRouter(runner: InvestigationRunner): Router {
  const router = Router();

  const createLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      sendApiError(
        res,
        429,
        "RATE_LIMITED",
        "Too many investigation requests; please wait a minute.",
      );
    },
  });

  router.post("/investigations", createLimiter, async (req, res, next) => {
    try {
      const parsed = CreateInvestigationRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(
          res,
          400,
          "VALIDATION_ERROR",
          "Invalid investigation request",
          parsed.error.flatten(),
        );
        return;
      }

      const started = await runner.startInvestigation(parsed.data);
      if (!started.ok) {
        sendApiError(
          res,
          started.status,
          started.code,
          started.message,
          started.details,
        );
        return;
      }

      res.status(202).json({ id: started.investigation.id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/investigations", async (_req, res, next) => {
    try {
      const investigations = await runner.store.listInvestigations();
      res.json({ investigations });
    } catch (err) {
      next(err);
    }
  });

  router.get("/investigations/:id", async (req, res, next) => {
    try {
      const detail = await runner.store.getInvestigation(String(req.params.id));
      if (!detail) {
        sendApiError(res, 404, "NOT_FOUND", "Investigation not found");
        return;
      }
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get("/investigations/:id/events", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const detail = await runner.store.getInvestigation(id);
      if (!detail) {
        sendApiError(res, 404, "NOT_FOUND", "Investigation not found");
        return;
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();

      const unsubscribe = runner.subscribe(id, (ev) => {
        res.write(`event: ${ev.type}\n`);
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
        if (ev.type === "done") {
          unsubscribe();
          res.end();
        }
      });

      req.on("close", () => {
        unsubscribe();
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/investigations/:id/cancel", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const detail = await runner.store.getInvestigation(id);
      if (!detail) {
        sendApiError(res, 404, "NOT_FOUND", "Investigation not found");
        return;
      }
      runner.cancel(id);
      res.json({ ok: true, id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/relationships/:id/evidence", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const replay = await runner.store.getRelationshipEvidence(id);
      if (!replay) {
        sendApiError(res, 404, "NOT_FOUND", "Relationship not found");
        return;
      }
      res.json(replay);
    } catch (err) {
      next(err);
    }
  });

  router.get("/companies/:id/snapshots", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const snapshots = await runner.store.listCompanySnapshots(id);
      if (!snapshots) {
        sendApiError(res, 404, "NOT_FOUND", "Company not found");
        return;
      }
      res.json({ snapshots });
    } catch (err) {
      next(err);
    }
  });

  router.get("/companies/:id/changes", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const changes = await runner.store.listCompanyChanges(id);
      if (!changes) {
        sendApiError(res, 404, "NOT_FOUND", "Company not found");
        return;
      }
      res.json({ changes });
    } catch (err) {
      next(err);
    }
  });

  router.get("/companies", async (_req, res, next) => {
    try {
      const companies = await runner.store.listCompanies();
      res.json({ companies });
    } catch (err) {
      next(err);
    }
  });

  router.get("/companies/:id", async (req, res, next) => {
    try {
      const dna = await runner.store.getCompanyDependencyDna(
        String(req.params.id),
      );
      if (!dna) {
        sendApiError(res, 404, "NOT_FOUND", "Company not found");
        return;
      }
      res.json(dna);
    } catch (err) {
      next(err);
    }
  });

  router.get("/providers", async (_req, res, next) => {
    try {
      const providers = await runner.store.listProviders();
      res.json({ providers });
    } catch (err) {
      next(err);
    }
  });

  router.get("/providers/:id/blast-radius", async (req, res, next) => {
    try {
      const fromStr =
        typeof req.query.from === "string" ? req.query.from : undefined;
      const toStr = typeof req.query.to === "string" ? req.query.to : undefined;
      const from = fromStr ? new Date(fromStr) : undefined;
      const to = toStr ? new Date(toStr) : undefined;
      const result = await runner.store.getProviderBlastRadius(
        String(req.params.id),
        from || to ? { from, to } : undefined,
      );
      if (!result) {
        sendApiError(res, 404, "NOT_FOUND", "Provider not found");
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get("/graph", async (req, res, next) => {
    try {
      const graph = await runner.store.getGraphData({
        minClass:
          typeof req.query.minClass === "string"
            ? req.query.minClass
            : undefined,
        category:
          typeof req.query.category === "string"
            ? req.query.category
            : undefined,
        company:
          typeof req.query.company === "string" ? req.query.company : undefined,
      });
      res.json(graph);
    } catch (err) {
      next(err);
    }
  });

  router.get("/evidence", async (req, res, next) => {
    try {
      const fromStr =
        typeof req.query.from === "string" ? req.query.from : undefined;
      const toStr = typeof req.query.to === "string" ? req.query.to : undefined;
      const items = await runner.store.searchEvidence({
        q: typeof req.query.q === "string" ? req.query.q : undefined,
        class: typeof req.query.class === "string" ? req.query.class : undefined,
        company:
          typeof req.query.company === "string" ? req.query.company : undefined,
        provider:
          typeof req.query.provider === "string"
            ? req.query.provider
            : undefined,
        from: fromStr ? new Date(fromStr) : undefined,
        to: toStr ? new Date(toStr) : undefined,
      });
      res.json({ evidences: items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/stats", async (_req, res, next) => {
    try {
      const stats = await runner.store.getStats();
      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
