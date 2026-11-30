import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  CreateResearchRequestSchema,
  FollowupResearchRequestSchema,
} from "@vendorgraph/shared";
import { SessionRunner } from "../../engine/session-runner.js";
import { sendApiError } from "../middleware/errors.js";

export function createResearchRouter(runner: SessionRunner): Router {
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
        "Too many research requests; please wait a minute.",
      );
    },
  });

  router.post("/", createLimiter, async (req, res, next) => {
    try {
      const parsed = CreateResearchRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(
          res,
          400,
          "VALIDATION_ERROR",
          "Invalid research request",
          parsed.error.flatten(),
        );
        return;
      }
      const session = await runner.startSession(parsed.data);
      res.status(202).json({ id: session.id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/", async (_req, res, next) => {
    try {
      const sessions = await runner.store.listSessions();
      res.json({ sessions });
    } catch (err) {
      next(err);
    }
  });

  router.get("/claims/:id/evidence", async (req, res, next) => {
    try {
      const detail = await runner.store.getClaimEvidence(req.params.id);
      if (!detail) {
        sendApiError(res, 404, "NOT_FOUND", "Claim not found");
        return;
      }
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const data = await runner.store.getSession(req.params.id);
      if (!data) {
        sendApiError(res, 404, "NOT_FOUND", "Research session not found");
        return;
      }
      const trimmedTasks = data.tasks.filter(
        (t) => t.skipReason === "BUDGET_TRIMMED",
      );
      res.json({
        ...data,
        estimate: {
          totalTasks: data.tasks.length,
          keptCount: data.tasks.length - trimmedTasks.length,
          trimmedCount: trimmedTasks.length,
          trimmedTasks,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/events", async (req, res, next) => {
    try {
      const data = await runner.store.getSession(req.params.id);
      if (!data) {
        sendApiError(res, 404, "NOT_FOUND", "Research session not found");
        return;
      }

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();

      const unsubscribe = runner.subscribe(data.session.id, (ev) => {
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

  router.get("/:id/report", async (req, res, next) => {
    try {
      const sessionData = await runner.store.getSession(req.params.id);
      if (!sessionData) {
        sendApiError(res, 404, "NOT_FOUND", "Research session not found");
        return;
      }
      const report = await runner.store.getLatestReport(req.params.id);
      if (!report) {
        sendApiError(res, 404, "NOT_FOUND", "Report not yet available");
        return;
      }
      res.json({ report });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/followup", createLimiter, async (req, res, next) => {
    try {
      const parsed = FollowupResearchRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        sendApiError(
          res,
          400,
          "VALIDATION_ERROR",
          "Invalid followup request",
          parsed.error.flatten(),
        );
        return;
      }
      const id = String(req.params.id);
      const session = await runner.createFollowup(id, parsed.data.question);
      if (!session) {
        sendApiError(res, 404, "NOT_FOUND", "Parent research session not found");
        return;
      }
      res.status(202).json({ id: session.id });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/deeper", createLimiter, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const session = await runner.createDeeper(id);
      if (!session) {
        sendApiError(res, 404, "NOT_FOUND", "Parent research session not found");
        return;
      }
      res.status(202).json({ id: session.id });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
