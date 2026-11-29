import { useEffect, useState, type ChangeEvent } from "react";
import { listBaseLineups, type BaseListing } from "../data/sources.ts";
import { useStore } from "../state/store.ts";

const REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin" as const;

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Shown by App when there is no recipe: pick a base lineup, or import a saved recipe. */
export function StartScreen() {
  const status = useStore((s) => s.status);
  const error = useStore((s) => s.error);
  const init = useStore((s) => s.init);
  const startFromBase = useStore((s) => s.startFromBase);
  const importRecipe = useStore((s) => s.importRecipe);

  const [listing, setListing] = useState<BaseListing[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const showCards = status !== "loading" && status !== "error";

  useEffect(() => {
    if (!showCards) return;
    let cancelled = false;
    listBaseLineups().then(
      (items) => {
        if (cancelled) return;
        setListing(items);
        setListError(null);
      },
      (e: unknown) => {
        if (!cancelled) setListError(messageOf(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [showCards]);

  if (status === "loading") {
    return (
      <section data-testid="StartScreen">
        <p>Loading…</p>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section data-testid="StartScreen">
        <p role="alert">{error ?? "Something went wrong."}</p>
        <button type="button" onClick={() => void init({ search: "" })}>
          Start over
        </button>
      </section>
    );
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const result = await importRecipe(await file.text());
    setImportError(result.ok ? null : result.error);
  };

  return (
    <section data-testid="StartScreen">
      <h1>Lineup Builder</h1>
      <div>
        <article aria-labelledby="start-from-base">
          <h2 id="start-from-base">Start from a base lineup</h2>
          {listError !== null ? (
            <p role="alert">{listError}</p>
          ) : listing === null ? (
            <p>Loading base lineups…</p>
          ) : (
            <ul>
              {listing.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    onClick={() =>
                      void startFromBase({
                        kind: "repo",
                        repo: REPO,
                        path: item.path,
                        ref: "main",
                      })
                    }
                  >
                    {item.cc} {item.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
        <article aria-labelledby="import-recipe">
          <h2 id="import-recipe">Import recipe</h2>
          <input type="file" accept=".json,application/json" aria-label="Recipe file" onChange={onFile} />
          {importError !== null && <p role="alert">{importError}</p>}
        </article>
      </div>
    </section>
  );
}
