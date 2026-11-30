import { describe, expect, it } from "vitest";
import * as sources from "../data/sources.ts";
import { useStore } from "../state/store.ts";
import * as lineupExport from "./export/lineup.ts";
import * as validate from "./export/validate.ts";
import * as lineup from "./lineup.ts";
import * as apply from "./recipe/apply.ts";
import * as compact from "./recipe/compact.ts";
import * as io from "./recipe/io.ts";
import * as callsign from "./regions/callsign.ts";
import * as channels from "./regions/channels.ts";
import * as correct from "./regions/correct.ts";
import * as filter from "./regions/filter.ts";
import * as resolve from "./regions/resolve.ts";

const contract: [string, Record<string, unknown>, string[]][] = [
  ["core/lineup", lineup, ["toWorking", "fromWorking", "firstNumber"]],
  ["recipe/apply", apply, ["applyOps"]],
  ["recipe/compact", compact, ["compactOps"]],
  [
    "recipe/io",
    io,
    ["serializeRecipe", "parseRecipe", "loadAutosave", "saveAutosave", "recipeUrlFromSearch"],
  ],
  ["regions/callsign", callsign, ["normalizeCallsign", "isLowPowerCallsign", "groupFeeds"]],
  ["regions/correct", correct, ["applyCorrections", "pickPrimary"]],
  ["regions/filter", filter, ["filterStations", "expandPresets"]],
  ["regions/channels", channels, ["regionChannels", "findNumberOverlaps", "newRegion"]],
  ["regions/resolve", resolve, ["resolveRegion"]],
  ["export/lineup", lineupExport, ["assembleLineup", "exportLineup", "buildSource", "buildNotes"]],
  ["export/validate", validate, ["validateLineup"]],
  [
    "data/sources",
    sources,
    ["listBaseLineups", "fetchBase", "latestSha", "loadIptv", "loadStaticData", "fetchRecipeUrl"],
  ],
];

describe("frozen contract functions exist", () => {
  for (const [mod, ns, names] of contract) {
    for (const name of names) {
      it(`${mod}.${name} is a function`, () => {
        expect(typeof ns[name]).toBe("function");
      });
    }
  }

  it("constants exist", () => {
    expect(correct.MAJOR_NETWORKS).toBeDefined();
    expect(validate.FILE_NAME_RE).toBeInstanceOf(RegExp);
    expect(io.AUTOSAVE_KEY).toBe("lineup-builder:recipe");
    expect(Object.keys(sources.URLS).sort()).toEqual(
      ["githubCommits", "githubContents", "iptvChannels", "iptvFeeds", "rawBase"].sort(),
    );
  });

  it("store exposes every action as a function", () => {
    const s = useStore.getState();
    for (const a of [
      "init",
      "startFromBase",
      "changeBase",
      "applyOp",
      "applyOps",
      "undo",
      "redo",
      "setMeta",
      "addRegion",
      "updateRegion",
      "removeRegion",
      "setRegionPlacement",
      "importRecipe",
      "exportRecipeText",
      "dropStaleOp",
      "retargetStaleOp",
      "removeOps",
      "replaceOp",
      "acceptBaseUpdate",
      "usePinnedBase",
    ] as const) {
      expect(typeof s[a]).toBe("function");
    }
  });
});
