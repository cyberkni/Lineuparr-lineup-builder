import { useStore } from "../state/store.ts";
import { plural } from "./states/format.ts";

const short = (sha: string | undefined): string => (sha ?? "").slice(0, 7);

/** Shown when the upstream base moved past the recipe's pinned sha. */
export function BaseUpdatedBanner() {
  const recipe = useStore((s) => s.recipe);
  const latestSha = useStore((s) => s.latestSha);
  const staleCount = useStore((s) => s.derived.stale.length);
  const acceptBaseUpdate = useStore((s) => s.acceptBaseUpdate);
  const pinBase = useStore((s) => s.usePinnedBase);

  const visible =
    Boolean(latestSha) &&
    recipe !== null &&
    recipe.base.kind === "repo" &&
    latestSha !== recipe.base.sha;

  if (!visible || recipe === null || latestSha === undefined) {
    return <section data-testid="BaseUpdatedBanner" hidden />;
  }

  return (
    <section data-testid="BaseUpdatedBanner" role="status">
      <p>
        The base lineup changed upstream ({short(recipe.base.kind === "repo" ? recipe.base.sha : undefined)}{" "}
        → {short(latestSha)}). Your edits were replayed on the new version.
        {staleCount > 0 &&
          ` ${plural(staleCount, "edit")} ${staleCount === 1 ? "needs" : "need"} attention.`}
      </p>
      <button type="button" onClick={() => void acceptBaseUpdate()}>
        Keep new version
      </button>
      <button type="button" onClick={() => void pinBase()}>
        Use my pinned version
      </button>
    </section>
  );
}
