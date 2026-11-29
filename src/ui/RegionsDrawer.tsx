import { useState } from "react";
import { useStore } from "../state/store.ts";
import { MarketSelect, RegionCard } from "./RegionCard.tsx";
import { formatAge } from "./states/format.ts";

const ZIP_RE = /^\d{5}$/;

function AddRegion({ onDone }: { onDone: () => void }) {
  const staticData = useStore((s) => s.staticData);
  const addRegion = useStore((s) => s.addRegion);
  const updateRegion = useStore((s) => s.updateRegion);
  const [zip, setZip] = useState("");
  const [override, setOverride] = useState<number | undefined>(undefined);

  const valid = ZIP_RE.test(zip);
  const dma = valid ? staticData?.zipDma[zip] : undefined;
  const effective = override ?? dma;
  const name = effective !== undefined ? staticData?.dmas[String(effective)]?.name : undefined;

  let message: string | null = null;
  if (valid && staticData === null) message = "Loading market data…";
  else if (valid && effective !== undefined) message = `${name ?? "Market"} (${effective})`;
  else if (valid) message = "Unknown zip code";

  const confirm = () => {
    if (!valid || effective === undefined) return;
    const before = useStore.getState().recipe?.regions.length ?? 0;
    addRegion(zip);
    const regions = useStore.getState().recipe?.regions ?? [];
    const added = regions[regions.length - 1];
    if (regions.length > before && added && override !== undefined && dma === undefined) {
      updateRegion(added.id, { dmaOverride: override });
    }
    onDone();
  };

  return (
    <form
      aria-label="New region"
      onSubmit={(e) => {
        e.preventDefault();
        confirm();
      }}
    >
      <label>
        Zip code{" "}
        <input
          type="text"
          inputMode="numeric"
          maxLength={5}
          value={zip}
          onChange={(e) => {
            setZip(e.target.value.replace(/\D/g, "").slice(0, 5));
            setOverride(undefined);
          }}
        />
      </label>
      {message !== null && <p data-testid="ZipResult">{message}</p>}
      {valid && staticData !== null && dma === undefined && (
        <MarketSelect value={override} onChange={setOverride} />
      )}
      <button type="submit" disabled={!valid || effective === undefined}>
        Confirm
      </button>{" "}
      <button type="button" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

export function RegionsDrawer() {
  const recipe = useStore((s) => s.recipe);
  const lineup = useStore((s) => s.derived.lineup);
  const setRegionPlacement = useStore((s) => s.setRegionPlacement);
  const iptv = useStore((s) => s.iptv);
  const [adding, setAdding] = useState(false);

  const regions = recipe?.regions ?? [];
  const placement = recipe?.regionPlacement ?? "end";
  const names = lineup.categories.map((c) => c.name);
  const current = placement === "end" ? "end" : `after:${placement.after}`;
  if (placement !== "end" && !names.includes(placement.after)) names.push(placement.after);

  return (
    <section data-testid="RegionsDrawer" aria-label="Regions">
      <h2>Regions</h2>
      {iptv?.offline === true && (
        <p role="status">{`Station data is from ${formatAge(iptv.fetchedAt, Date.now())} ago (offline)`}</p>
      )}
      {recipe !== null && (
        <label>
          Placement{" "}
          <select
            value={current}
            onChange={(e) => {
              const v = e.target.value;
              setRegionPlacement(v === "end" ? "end" : { after: v.slice("after:".length) });
            }}
          >
            <option value="end">End of lineup</option>
            {names.map((n) => (
              <option key={n} value={`after:${n}`}>
                After {n}
              </option>
            ))}
          </select>
        </label>
      )}
      {adding ? (
        <AddRegion onDone={() => setAdding(false)} />
      ) : (
        <button type="button" onClick={() => setAdding(true)}>
          + Add region
        </button>
      )}
      {regions.map((r, i) => (
        <RegionCard key={r.id} region={r} index={i} count={regions.length} />
      ))}
    </section>
  );
}
