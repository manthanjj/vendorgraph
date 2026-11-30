import { z } from "zod";
import type { Adapter, AdapterContext, AdapterResult } from "../adapter.js";
import {
  getScrapingdogClient,
  JS_OR_SCREENSHOT_TIMEOUT_MS,
  type ScrapingdogClient,
} from "./client.js";

export const ScreenshotParamsSchema = z.object({
  url: z.string().url(),
  fullPage: z.boolean().default(false),
  width: z.number().int().positive().default(1366),
  height: z.number().int().positive().default(900),
  wait_until: z
    .enum(["load", "domcontentloaded", "networkidle"])
    .default("networkidle"),
  format: z.enum(["png", "jpg", "webp"]).default("png"),
  quality: z.number().int().min(1).max(100).optional(),
});

export type ScreenshotParams = z.input<typeof ScreenshotParamsSchema>;

export const ScreenshotResponseSchema = z.object({
  buffer: z.instanceof(Buffer),
  contentType: z.string(),
  bytes: z.number().int().nonnegative(),
});

export type ScreenshotData = z.infer<typeof ScreenshotResponseSchema>;

export class ScreenshotAdapter
  implements Adapter<ScreenshotParams, ScreenshotData>
{
  readonly name = "screenshot";

  constructor(private readonly client: ScrapingdogClient = getScrapingdogClient()) {}

  isEnabled(): boolean {
    return true;
  }

  isConfigured(): boolean {
    return this.client.isConfigured();
  }

  creditsFor(_params: ScreenshotParams): number {
    return 5;
  }

  async execute(
    rawParams: ScreenshotParams,
    ctx?: AdapterContext,
  ): Promise<AdapterResult<ScreenshotData>> {
    const parsed = ScreenshotParamsSchema.parse(rawParams);
    const queryParams: Record<string, string | number | boolean | undefined> = {
      url: parsed.url,
      fullPage: parsed.fullPage,
      width: parsed.width,
      height: parsed.height,
      wait_until: parsed.wait_until,
      format: parsed.format,
      quality: parsed.quality,
    };

    const res = await this.client.request<ArrayBuffer | Buffer | Uint8Array>({
      api: this.name,
      endpoint: "/screenshot",
      params: queryParams,
      credits: this.creditsFor(parsed),
      timeoutMs: JS_OR_SCREENSHOT_TIMEOUT_MS,
      responseType: "arraybuffer",
      ctx,
    });

    if (!res.ok) return res;

    const raw = res.data.payload;
    const buffer = Buffer.isBuffer(raw)
      ? raw
      : raw instanceof ArrayBuffer
        ? Buffer.from(raw)
        : ArrayBuffer.isView(raw)
          ? Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
          : Buffer.from([]);

    const contentType = res.data.contentType ?? `image/${parsed.format}`;
    const validated = ScreenshotResponseSchema.safeParse({
      buffer,
      contentType,
      bytes: buffer.byteLength,
    });

    if (!validated.success || buffer.byteLength === 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_RESPONSE",
          message: "Screenshot response was empty or invalid binary image",
          retryable: false,
          httpStatus: res.data.httpStatus,
        },
        meta: res.meta,
      };
    }

    return {
      ok: true,
      data: validated.data,
      meta: res.meta,
    };
  }
}
