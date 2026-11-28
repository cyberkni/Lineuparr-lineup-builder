import type { Region, Rule } from "../types.ts";
import type { Station, StationRow } from "./types.ts";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const byCallsign = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function globToRegExp(glob: string): RegExp {
  const body = fold(glob)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}$`);
}

function ruleMatches(rule: Rule, station: Station): boolean {
  const entries = rule.match.map(fold);
  switch (rule.field) {
    case "network":
      return station.network !== null && entries.includes(fold(station.network));
    case "language":
      return station.languages.some((l) => entries.includes(fold(l)));
    case "category":
      return station.categories.some((c) => entries.includes(fold(c)));
    case "callsign": {
      const cs = fold(station.callsign);
      return rule.match.some((g) => globToRegExp(g).test(cs));
    }
  }
}

type Status = StationRow["status"];
const KEPT: Status = { kind: "kept" };

/** Pipeline steps 7-10; every station gets a row, in input order. */
export function filterStations(stations: Station[], region: Region): StationRow[] {
  const status: Status[] = stations.map(() => KEPT);
  const dedupeInfo: (StationRow["dedupe"] | undefined)[] = stations.map(() => undefined);
  const isKept = (i: number) => status[i]!.kind === "kept";

  // Step 7: low-power
  stations.forEach((s, i) => {
    if (s.lowPower && !region.showLowPower) {
      status[i] = { kind: "excluded", reason: { by: "lowPower" } };
    }
  });

  // Step 8: rules, first match decides
  stations.forEach((s, i) => {
    if (!isKept(i)) return;
    for (let r = 0; r < region.rules.length; r++) {
      const rule = region.rules[r]!;
      if (!ruleMatches(rule, s)) continue;
      if (rule.action === "exclude") {
        status[i] = { kind: "excluded", reason: { by: "rule", ruleIndex: r } };
      }
      break;
    }
  });

  // Step 9: dedupe by network
  if (region.dedupeByNetwork !== false) {
    const groups = new Map<string, number[]>();
    stations.forEach((s, i) => {
      if (!isKept(i) || s.network === null) return;
      const key = fold(s.network);
      const g = groups.get(key);
      if (g) g.push(i);
      else groups.set(key, [i]);
    });
    const preferKeys = Object.keys(region.preferNetwork).sort(byCallsign);
    for (const [key, members] of [...groups.entries()].sort((a, b) => byCallsign(a[0], b[0]))) {
      if (members.length < 2) continue;
      const sorted = [...members].sort((a, b) =>
        byCallsign(stations[a]!.callsign, stations[b]!.callsign),
      );
      const candidates = sorted.map((i) => stations[i]!.callsign);
      const network = stations[sorted[0]!]!.network!;
      const preferKey = preferKeys.find((k) => fold(k) === key);
      const prefer = preferKey === undefined ? undefined : region.preferNetwork[preferKey];
      const preferFold = prefer === undefined ? undefined : fold(prefer);
      let chosenIdx = sorted.find((i) => fold(stations[i]!.callsign) === preferFold);
      let preferIgnored: string | undefined;
      if (chosenIdx === undefined) {
        chosenIdx = [...sorted].sort((a, b) => {
          const lp = Number(stations[a]!.lowPower) - Number(stations[b]!.lowPower);
          return lp !== 0 ? lp : byCallsign(stations[a]!.callsign, stations[b]!.callsign);
        })[0]!;
        if (prefer !== undefined) {
          const existing = stations.find((s) => fold(s.callsign) === preferFold);
          if (existing) preferIgnored = existing.callsign;
        }
      }
      const chosen = stations[chosenIdx]!.callsign;
      for (const i of sorted) {
        dedupeInfo[i] = { network, candidates, chosen, ...(preferIgnored ? { preferIgnored } : {}) };
        if (i !== chosenIdx) {
          status[i] = { kind: "excluded", reason: { by: "dedupe", keptCallsign: chosen } };
        }
      }
    }
  }

  // Step 10: manual exclude (a dedupe loser is not resurrected)
  const manual = new Set(region.excludeStations.map(fold));
  stations.forEach((s, i) => {
    if (isKept(i) && manual.has(fold(s.callsign))) {
      status[i] = { kind: "excluded", reason: { by: "manual" } };
    }
  });

  return stations.map((station, i) => {
    const row: StationRow = { station, status: status[i]! };
    const d = dedupeInfo[i];
    if (d) row.dedupe = d;
    return row;
  });
}

export function expandPresets(name: "no-spanish"): Rule[] {
  if (name !== "no-spanish") throw new Error(`unknown preset: ${String(name)}`);
  return [
    {
      action: "exclude",
      field: "network",
      match: [
        "Telemundo",
        "Univision",
        "UniMás",
        "TeleXitos",
        "Estrella TV",
        "Azteca América",
        "LATV",
        "TeleMundo Puerto Rico",
      ],
    },
    { action: "exclude", field: "language", match: ["spa"] },
  ];
}
