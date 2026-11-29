import { useState } from "react";
import type { Feed, StationRow } from "../core/regions/types.ts";
import type { Region } from "../core/types.ts";
import { useStore } from "../state/store.ts";

const CALLSIGN_RE = /^[KW][A-Z0-9]{2,5}(-[A-Z]{1,2})?$/i;

/** Status text for one row; `ruleIndex` is 0-based in the store and 1-based here. */
export function statusText(status: StationRow["status"]): string {
  if (status.kind === "kept") return "kept";
  const r = status.reason;
  switch (r.by) {
    case "lowPower":
      return "excluded: low-power";
    case "rule":
      return `excluded: rule ${r.ruleIndex + 1}`;
    case "dedupe":
      return `excluded: dedupe → ${r.keptCallsign}`;
    case "manual":
      return "excluded: manual";
  }
}

/** Name of a subchannel as it appears on the board ("WPIX Antenna TV"). */
export function subchannelLabel(display: string, feed: Feed): string {
  const raw = feed.name.trim();
  const sub = raw && !CALLSIGN_RE.test(raw) ? raw : feed.channelId.replace(/\.us$/i, "");
  return `${display} ${sub}`;
}

const sameCallsign = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function StationTable({ region, rows }: { region: Region; rows: StationRow[] }) {
  const updateRegion = useStore((s) => s.updateRegion);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const toggleOpen = (callsign: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(callsign)) next.delete(callsign);
      else next.add(callsign);
      return next;
    });

  const setIncluded = (callsign: string, included: boolean) => {
    const rest = region.excludeStations.filter((c) => !sameCallsign(c, callsign));
    updateRegion(region.id, { excludeStations: included ? rest : [...rest, callsign] });
  };

  const prefer = (network: string, callsign: string) => {
    if (region.preferNetwork[network] === callsign) return;
    updateRegion(region.id, { preferNetwork: { ...region.preferNetwork, [network]: callsign } });
  };

  const setSubchannel = (key: string, on: boolean) => {
    const rest = region.includeSubchannels.filter((k) => k !== key);
    updateRegion(region.id, { includeSubchannels: on ? [...rest, key] : rest });
  };

  return (
    <div data-testid="StationTable">
      <table>
        <thead>
          <tr>
            <th scope="col">Include</th>
            <th scope="col">Callsign</th>
            <th scope="col">Network</th>
            <th scope="col">Language</th>
            <th scope="col">Status</th>
            <th scope="col">Pick</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const st = row.station;
            const kept = row.status.kind === "kept";
            const manual = region.excludeStations.some((c) => sameCallsign(c, st.callsign));
            const canToggle = kept || manual;
            const expanded = open.has(st.callsign);
            const dedupe = row.dedupe;
            const inGroup = dedupe !== undefined && dedupe.candidates.includes(st.callsign);
            return [
              <tr key={st.callsign}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Include ${st.callsign}`}
                    checked={kept}
                    disabled={!canToggle}
                    title={canToggle ? undefined : statusText(row.status)}
                    onChange={(e) => setIncluded(st.callsign, e.target.checked)}
                  />
                </td>
                <th scope="row">
                  {st.callsign}
                  {st.display !== st.callsign && <span> ({st.display})</span>}
                </th>
                <td>{st.network ?? "—"}</td>
                <td>{st.languages.join(", ") || "—"}</td>
                <td>
                  {statusText(row.status)}
                  {dedupe?.preferIgnored !== undefined && (
                    <div role="note">
                      Your pick {dedupe.preferIgnored} is excluded by a rule; using {dedupe.chosen}
                    </div>
                  )}
                  {st.subchannels.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={`Subchannels of ${st.callsign}`}
                      onClick={() => toggleOpen(st.callsign)}
                    >
                      Subchannels ({st.subchannels.length})
                    </button>
                  )}
                </td>
                <td>
                  {dedupe !== undefined && inGroup && (
                    <input
                      type="radio"
                      name={`prefer-${region.id}-${dedupe.network}`}
                      aria-label={`Prefer ${st.callsign} for ${dedupe.network}`}
                      checked={dedupe.chosen === st.callsign}
                      onChange={() => {}}
                      onClick={() => prefer(dedupe.network, st.callsign)}
                    />
                  )}
                </td>
              </tr>,
              expanded && (
                <tr key={`${st.callsign}-subs`}>
                  <td />
                  <td colSpan={5}>
                    <ul>
                      {st.subchannels.map((f) => (
                        <li key={f.key}>
                          <label>
                            <input
                              type="checkbox"
                              checked={region.includeSubchannels.includes(f.key)}
                              onChange={(e) => setSubchannel(f.key, e.target.checked)}
                            />{" "}
                            {subchannelLabel(st.display, f)}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
