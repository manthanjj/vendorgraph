import fs from "node:fs";
import zlib from "node:zlib";
import { Router } from "express";
import type { VendorGraphStore } from "../../modules/vendorgraph/investigation/store.js";
import { sendApiError } from "../middleware/errors.js";

export function createArtifactsRouter(store: VendorGraphStore): Router {
  const router = Router();

  router.get("/:id", async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const artifact = await store.getArtifact(id);
      if (!artifact) {
        sendApiError(res, 404, "NOT_FOUND", "Artifact not found");
        return;
      }

      if (!fs.existsSync(artifact.storagePath)) {
        sendApiError(res, 404, "NOT_FOUND", "Artifact file missing on disk");
        return;
      }

      const raw = fs.readFileSync(artifact.storagePath);

      if (artifact.contentType.startsWith("image/")) {
        res.setHeader("Content-Type", artifact.contentType);
        res.setHeader("Content-Disposition", "inline");
        res.send(raw);
        return;
      }

      // Never serve HTML as text/html — always gunzip if needed and serve as text/plain attachment
      const content = artifact.storagePath.endsWith(".gz")
        ? zlib.gunzipSync(raw)
        : raw;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${artifact.sha256}.html.txt"`,
      );
      res.send(content);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
