import { create } from "zustand";
import type { Issue } from "../core/export/validate.ts";
import type { NumberOverlap, RegionResult } from "../core/regions/types.ts";
import type {
  BaseRef,
  Corrections,
  DmaInfo,
  IptvChannel,
  IptvFeed,
  Lineup,
  Op,
  Recipe,
  Region,
  StaleOp,
  WorkingLineup,
} from "../core/types.ts";

export type Derived = {
  lineup: WorkingLineup;
  stale: StaleOp[];
  regions: RegionResult[];
  exported: Lineup | null;
  validation: { errors: Issue[]; warnings: Issue[] };
  overlaps: NumberOverlap[];
};

export type AppState = {
  status: "idle" | "loading" | "ready" | "error";
  error?: string;
  recipe: Recipe | null;
  base: Lineup | null;
  baseSha?: string;
  latestSha?: string;
  iptv: {
    channels: IptvChannel[];
    feeds: IptvFeed[];
    fetchedAt: number;
    fromCache: boolean;
    offline: boolean;
  } | null;
  staticData: {
    zipDma: Record<string, number>;
    dmas: Record<string, DmaInfo>;
    corrections: Corrections;
  } | null;
  derived: Derived;
  canUndo: boolean;
  canRedo: boolean;
  // actions
  /** autosave -> ?recipe= -> start screen */
  init(opts?: { search?: string }): Promise<void>;
  startFromBase(ref: BaseRef): Promise<void>;
  /** keep ops + regions, replay on new base */
  changeBase(ref: BaseRef): Promise<void>;
  applyOp(op: Op): void;
  /** batch = one undo step */
  applyOps(ops: Op[]): void;
  undo(): void;
  redo(): void;
  setMeta(patch: Partial<Recipe["meta"]>): void;
  addRegion(zip: string): void;
  updateRegion(id: string, patch: Partial<Region>): void;
  removeRegion(id: string): void;
  setRegionPlacement(p: Recipe["regionPlacement"]): void;
  importRecipe(text: string): Promise<{ ok: true } | { ok: false; error: string }>;
  exportRecipeText(): string;
  dropStaleOp(index: number): void;
  retargetStaleOp(index: number, op: Op): void;
  /** re-pin base.sha to latest */
  acceptBaseUpdate(): Promise<void>;
  /** go back to the pinned sha */
  usePinnedBase(): Promise<void>;
};

const notImplemented = (name: string) => (): never => {
  throw new Error(`not implemented: ${name}`);
};

export const useStore = create<AppState>()(() => ({
  status: "idle",
  recipe: null,
  base: null,
  iptv: null,
  staticData: null,
  derived: {
    lineup: { header: {}, categories: [] },
    stale: [],
    regions: [],
    exported: null,
    validation: { errors: [], warnings: [] },
    overlaps: [],
  },
  canUndo: false,
  canRedo: false,
  init: notImplemented("init"),
  startFromBase: notImplemented("startFromBase"),
  changeBase: notImplemented("changeBase"),
  applyOp: notImplemented("applyOp"),
  applyOps: notImplemented("applyOps"),
  undo: notImplemented("undo"),
  redo: notImplemented("redo"),
  setMeta: notImplemented("setMeta"),
  addRegion: notImplemented("addRegion"),
  updateRegion: notImplemented("updateRegion"),
  removeRegion: notImplemented("removeRegion"),
  setRegionPlacement: notImplemented("setRegionPlacement"),
  importRecipe: notImplemented("importRecipe"),
  exportRecipeText: notImplemented("exportRecipeText"),
  dropStaleOp: notImplemented("dropStaleOp"),
  retargetStaleOp: notImplemented("retargetStaleOp"),
  acceptBaseUpdate: notImplemented("acceptBaseUpdate"),
  usePinnedBase: notImplemented("usePinnedBase"),
}));
