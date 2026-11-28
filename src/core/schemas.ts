import { z } from "zod";

/** Channel number: integer or a range string like "923-946". */
export const ChannelNumberSchema = z.union([z.number().int(), z.string().regex(/^\d+(-\d+)?$/)]);

/** Unknown fields survive (loose object = passthrough). */
export const ChannelSchema = z.looseObject({
  name: z.string().min(1),
  number: ChannelNumberSchema,
  aliases: z.array(z.string()).optional(),
  epg_ids: z.array(z.string()).optional(),
  addon: z.unknown().optional(),
  notes: z.string().optional(),
});

export const LineupSchema = z.looseObject({
  package: z.string().optional(),
  date: z.string().optional(),
  description: z.string().optional(),
  source: z.string().optional(),
  notes: z.unknown().optional(),
  categories: z.record(z.string(), z.array(ChannelSchema)),
});

// ---- Recipe ---------------------------------------------------------------------------------

export const BaseRefSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("repo"),
    repo: z.literal("PiratesIRC/Dispatcharr-Lineuparr-Plugin"),
    path: z.string(),
    ref: z.string(),
    sha: z.string().optional(),
  }),
  z.object({ kind: z.literal("url"), url: z.string(), sha256: z.string().optional() }),
  z.object({ kind: z.literal("embedded"), lineup: LineupSchema }),
]);

export const ChannelRefSchema = z.object({
  cat: z.string(),
  name: z.string(),
  number: ChannelNumberSchema.optional(),
});

export const OpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addCategory"), name: z.string(), index: z.number().int().optional() }),
  z.object({ op: z.literal("renameCategory"), from: z.string(), to: z.string() }),
  z.object({
    op: z.literal("removeCategory"),
    name: z.string(),
    channels: z.union([z.literal("delete"), z.object({ moveTo: z.string() })]),
  }),
  z.object({ op: z.literal("moveCategory"), name: z.string(), index: z.number().int() }),
  z.object({
    op: z.literal("moveChannel"),
    ch: ChannelRefSchema,
    to: z.string(),
    index: z.number().int().optional(),
  }),
  z.object({
    op: z.literal("copyChannel"),
    ch: ChannelRefSchema,
    to: z.string(),
    index: z.number().int().optional(),
  }),
  z.object({ op: z.literal("removeChannel"), ch: ChannelRefSchema }),
  z.object({ op: z.literal("reorderChannel"), ch: ChannelRefSchema, index: z.number().int() }),
]);

export const RuleSchema = z.object({
  action: z.enum(["exclude", "include"]),
  field: z.enum(["language", "network", "category", "callsign"]),
  match: z.array(z.string()),
});

export const RegionSchema = z.object({
  id: z.string(),
  zip: z.string().regex(/^\d{5}$/),
  dmaOverride: z.number().int().optional(),
  category: z.string(),
  numberStart: z.number().int(),
  rules: z.array(RuleSchema),
  preferNetwork: z.record(z.string(), z.string()),
  dedupeByNetwork: z.boolean(),
  includeSubchannels: z.array(z.string()),
  excludeStations: z.array(z.string()),
  showLowPower: z.boolean().optional(),
});

export const RECIPE_SCHEMA_ID = "lineup-builder/recipe@1";

export const RecipeSchema = z.object({
  schema: z.literal(RECIPE_SCHEMA_ID),
  meta: z.object({
    package: z.string(),
    description: z.string().optional(),
    fileName: z.string(),
  }),
  base: BaseRefSchema,
  ops: z.array(OpSchema),
  regions: z.array(RegionSchema),
  regionPlacement: z.union([z.literal("end"), z.object({ after: z.string() })]),
});

// ---- iptv-org, corrections, markets -----------------------------------------------------------

export const IptvFeedSchema = z.object({
  channel: z.string(),
  id: z.string(),
  name: z.string(),
  alt_names: z.array(z.string()),
  is_main: z.boolean(),
  broadcast_area: z.array(z.string()),
  timezones: z.array(z.string()),
  languages: z.array(z.string()),
  format: z.string().nullable(),
});

export const IptvChannelSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  alt_names: z.array(z.string()),
  network: z.string().nullable(),
  owners: z.array(z.string()),
  country: z.string(),
  categories: z.array(z.string()),
});

export const CorrectionsSchema = z.object({
  cityDma: z.record(z.string(), z.number().int()),
  stations: z.record(
    z.string(),
    z.object({
      network: z.string().optional(),
      languages: z.array(z.string()).optional(),
      primaryChannel: z.string().nullable().optional(),
      dropFeeds: z.array(z.string()).optional(),
      addFeeds: z
        .array(
          z.object({
            channel: z.string(),
            primary: z.boolean().optional(),
            name: z.string().optional(),
          }),
        )
        .optional(),
      add: z
        .object({
          dma: z.number().int(),
          cityCode: z.string(),
          network: z.string(),
          display: z.string(),
          languages: z.array(z.string()),
        })
        .optional(),
    }),
  ),
});

export const DmaInfoSchema = z.object({
  name: z.string(),
  cities: z.array(z.string()),
  states: z.array(z.string()),
});
