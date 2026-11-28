import type { z } from "zod";
import type {
  BaseRefSchema,
  ChannelRefSchema,
  ChannelSchema,
  CorrectionsSchema,
  DmaInfoSchema,
  IptvChannelSchema,
  IptvFeedSchema,
  LineupSchema,
  OpSchema,
  RecipeSchema,
  RegionSchema,
  RuleSchema,
} from "./schemas.ts";

export type Channel = z.infer<typeof ChannelSchema>;
export type Lineup = z.infer<typeof LineupSchema>;
export type BaseRef = z.infer<typeof BaseRefSchema>;
export type ChannelRef = z.infer<typeof ChannelRefSchema>;
export type Op = z.infer<typeof OpSchema>;
export type Rule = z.infer<typeof RuleSchema>;
export type Region = z.infer<typeof RegionSchema>;
export type Recipe = z.infer<typeof RecipeSchema>;
export type IptvFeed = z.infer<typeof IptvFeedSchema>;
export type IptvChannel = z.infer<typeof IptvChannelSchema>;
export type Corrections = z.infer<typeof CorrectionsSchema>;
export type DmaInfo = z.infer<typeof DmaInfoSchema>;

/** Ordered-array lineup model (JSON.parse reorders integer-like object keys). */
export type Category = { name: string; channels: Channel[] };
export type WorkingLineup = { header: Omit<Lineup, "categories">; categories: Category[] };

export type StaleOp = { index: number; op: Op; reason: string };
export type Issue = { code: string; message: string; category?: string; channel?: string };
