import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { loadEnv } from "../../../config/env.js";

export interface StoredArtifactMeta {
  sha256: string;
  contentType: string;
  bytes: number;
  storagePath: string;
}

export function storeHtmlArtifact(
  html: string,
  artifactDir = loadEnv().ARTIFACT_DIR,
): StoredArtifactMeta {
  const rawBuffer = Buffer.from(html, "utf8");
  const sha256 = crypto.createHash("sha256").update(rawBuffer).digest("hex");
  const gzipped = zlib.gzipSync(rawBuffer);

  const absDir = path.resolve(process.cwd(), artifactDir);
  fs.mkdirSync(absDir, { recursive: true });
  const filePath = path.join(absDir, `${sha256}.html.gz`);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, gzipped);
  }

  return {
    sha256,
    contentType: "text/html",
    bytes: rawBuffer.byteLength,
    storagePath: filePath,
  };
}

export function storeBinaryArtifact(
  buffer: Buffer,
  contentType: string,
  ext = "png",
  artifactDir = loadEnv().ARTIFACT_DIR,
): StoredArtifactMeta {
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const absDir = path.resolve(process.cwd(), artifactDir);
  fs.mkdirSync(absDir, { recursive: true });
  const filePath = path.join(absDir, `${sha256}.${ext}`);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, buffer);
  }

  return {
    sha256,
    contentType,
    bytes: buffer.byteLength,
    storagePath: filePath,
  };
}
