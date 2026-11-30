import { z } from "zod";
import type { ApiSpec } from "../../types.js";

const InputSchema = z
  .object({
    data_id: z.string().optional(),
    place_id: z.string().optional(),
    ludocid: z.string().optional(),
    country: z.string().optional(),
  })
  .refine((v) => Boolean(v.data_id || v.place_id || v.ludocid), {
    message: "At least one of data_id, place_id, or ludocid is required",
  });

const OutputSchema = z.record(z.unknown());

export const sdGoogleMapsPlacesSpec: ApiSpec<
  z.input<typeof InputSchema>,
  z.infer<typeof OutputSchema>
> = {
  id: "sd.google_maps_places",
  name: "Scrapingdog Google Maps Places API",
  provider: "scrapingdog",
  category: "local",
  capabilities: ["local_listing"],
  description: "Full Google Maps business profile (hours, ratings, coordinates)",
  docsUrl: "https://docs.scrapingdog.com/google-maps-places-api",
  statusUrl: "https://www.scrapingdog.com/status/apis/google-maps-places-api/",
  checkedAt: "2026-11-30",
  method: "GET",
  endpoint: "/google_maps/places",
  auth: "query_api_key",
  input: InputSchema,
  sampleInput: { place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4", country: "in" },
  creditCost: () => 5,
  output: OutputSchema,
  normalize: (data) => [
    {
      kind: "listing",
      entityName: typeof data.title === "string" ? data.title : undefined,
      data,
    },
  ],
  timeoutMs: 12_000,
  maxRetries: 1,
  responseType: "json",
  inScope: true,
};
