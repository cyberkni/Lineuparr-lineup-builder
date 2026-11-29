import { useStore } from "../state/store.ts";
import { formatAge, plural } from "./states/format.ts";


function scrollToAttention(): void {
  const el = document.getElementById("needs-attention");
  el?.scrollIntoView?.({ behavior: "smooth", block: "start" });
}

/** Up to three status chips in the top bar: upstream base change, stale ops, iptv-org cache age. */
export function StatusChips() {
  const recipe = useStore((s) => s.recipe);
  const latestSha = useStore((s) => s.latestSha);
  const staleCount = useStore((s) => s.derived.stale.length);
  const iptv = useStore((s) => s.iptv);

  const baseUpdated =
    Boolean(latestSha) &&
    recipe !== null &&
    recipe.base.kind === "repo" &&
    latestSha !== recipe.base.sha;

  if (!baseUpdated && staleCount === 0 && iptv === null) {
    return <section data-testid="StatusChips" hidden />;
  }

  return (
    <section data-testid="StatusChips" aria-label="Status">
      {baseUpdated && <span className="chip">Base updated upstream</span>}
      {staleCount > 0 && (
        <button type="button" className="chip" onClick={scrollToAttention}>
          {plural(staleCount, "stale op")}
        </button>
      )}
      {iptv !== null && (
        <span className="chip">
          iptv-org cache {formatAge(iptv.fetchedAt, Date.now())}
          {iptv.offline ? " · offline" : ""}
        </span>
      )}
    </section>
  );
}
