import type { Region } from "../core/types.ts";
import type { RegionResult } from "../core/regions/types.ts";
import { useStore } from "../state/store.ts";
import { RuleEditor } from "./RuleEditor.tsx";
import { ErrorState, Loading } from "./states/index.tsx";
import { StationTable } from "./StationTable.tsx";

/** Where "report a missing station" links go. */
export const REPORT_ISSUE_URL = "https://github.com/cyberkni/Lineuparr-lineup-builder/issues/new";

/** Prefilled new-issue URL for a region (zip, market, kept callsigns). */
export function reportMissingStationUrl(region: Region, result: RegionResult | undefined): string {
  const market =
    result?.dma != null ? `${result.dmaName ?? "Unknown"} (${result.dma})` : "unknown";
  const kept = (result?.rows ?? [])
    .filter((r) => r.status.kind === "kept")
    .map((r) => r.station.callsign);
  const body = [
    "A local station is missing from this region.",
    "",
    `Zip: ${region.zip}`,
    `Market: ${market}`,
    `Kept callsigns: ${kept.join(", ") || "none"}`,
    "",
    "Missing station (callsign, network):",
  ].join("\n");
  const q = new URLSearchParams({ title: `Missing station in ${market} (zip ${region.zip})`, body });
  return `${REPORT_ISSUE_URL}?${q.toString()}`;
}

/** Select of every DMA sorted by name; shared by the add form and unknown-zip cards. */
export function MarketSelect({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (dma: number | undefined) => void;
}) {
  const dmas = useStore((s) => s.staticData?.dmas);
  const options = Object.entries(dmas ?? {})
    .map(([id, info]) => ({ id: Number(id), name: info.name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  return (
    <label>
      Override market{" "}
      <select
        value={value === undefined ? "" : String(value)}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      >
        <option value="">Choose a market…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name} ({o.id})
          </option>
        ))}
      </select>
    </label>
  );
}

export function RegionCard({
  region,
  index,
  count,
}: {
  region: Region;
  index: number;
  count: number;
}) {
  const result = useStore((s) => s.derived.regions.find((r) => r.regionId === region.id));
  const overlaps = useStore((s) => s.derived.overlaps);
  const regions = useStore((s) => s.recipe?.regions);
  const iptv = useStore((s) => s.iptv);
  const iptvError = useStore((s) => s.iptvError);
  const staticData = useStore((s) => s.staticData);
  const staticError = useStore((s) => s.staticError);
  const updateRegion = useStore((s) => s.updateRegion);
  const removeRegion = useStore((s) => s.removeRegion);
  const moveRegion = useStore((s) => s.moveRegion);
  const reloadData = useStore((s) => s.reloadData);

  const labelOf = (id: string) => regions?.find((r) => r.id === id)?.category ?? id;
  const warnings = overlaps
    .filter((o) => o.a === region.id || o.b === region.id)
    .map((o) => {
      const other = o.a === region.id ? o.b : o.a;
      const target = other === "base" ? "the base lineup" : labelOf(other);
      return `Numbers ${o.from}–${o.to} overlap ${target}`;
    });

  let body;
  if (staticData === null) {
    body = staticError ? (
      <ErrorState
        message={`Market data failed to load: ${staticError}`}
        hint="Check your connection and retry. The board still works without regions."
        onRetry={() => void reloadData()}
      />
    ) : (
      <Loading label="Loading market data…" />
    );
  } else if (iptv === null) {
    body = iptvError ? (
      <ErrorState
        message={`Station data failed to load: ${iptvError}`}
        hint="Check your connection and retry. The board still works without regions."
        onRetry={() => void reloadData()}
      />
    ) : (
      <Loading label="Loading station data…" />
    );
  } else if (result === undefined) {
    body = <Loading label="Loading stations…" />;
  } else if (result.error === "unknown-zip") {
    body = (
      <div>
        <p>Unknown zip code</p>
        <MarketSelect
          value={region.dmaOverride}
          onChange={(dma) => updateRegion(region.id, { dmaOverride: dma })}
        />
      </div>
    );
  } else {
    body = (
      <>
        <RuleEditor region={region} />
        <StationTable region={region} rows={result.rows} />
      </>
    );
  }

  const market =
    result?.dma != null ? `${result.dmaName ?? `Market ${result.dma}`} (${result.dma})` : null;

  return (
    <section data-testid="RegionCard" aria-label={`Region ${region.category}`}>
      <header>
        <h3>{market ?? `Zip ${region.zip}`}</h3>
        <p>Zip {region.zip}</p>
      </header>
      {warnings.map((w) => (
        <p key={w} role="alert">
          {w}
        </p>
      ))}
      <label>
        Category{" "}
        <input
          key={region.category}
          type="text"
          defaultValue={region.category}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v !== "" && v !== region.category) updateRegion(region.id, { category: v });
          }}
        />
      </label>{" "}
      <label>
        Number start{" "}
        <input
          key={region.numberStart}
          type="number"
          defaultValue={region.numberStart}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isInteger(v) && v !== region.numberStart) {
              updateRegion(region.id, { numberStart: v });
            }
          }}
        />
      </label>{" "}
      <button
        type="button"
        aria-label={`Move ${region.category} up`}
        disabled={index <= 0}
        onClick={() => moveRegion(region.id, index - 1)}
      >
        ↑
      </button>{" "}
      <button
        type="button"
        aria-label={`Move ${region.category} down`}
        disabled={index >= count - 1}
        onClick={() => moveRegion(region.id, index + 1)}
      >
        ↓
      </button>{" "}
      <button type="button" onClick={() => removeRegion(region.id)}>
        Remove region
      </button>{" "}
      <a href={reportMissingStationUrl(region, result)} target="_blank" rel="noreferrer">
        Report missing station
      </a>
      {body}
    </section>
  );
}
