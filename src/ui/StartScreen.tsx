import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { listBaseLineups, type BaseListing } from "../data/sources.ts";
import type { BaseRef } from "../core/types.ts";
import { useStore } from "../state/store.ts";
import { ErrorState, Loading } from "./states/index.tsx";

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
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState<BaseRef | null>(null);
  const storeError = useStore((s) => s.error);

  const lastStart = useRef<BaseRef | null>(null);
  const start = (ref: BaseRef): void => {
    lastStart.current = ref;
    setStarting(ref);
    void startFromBase(ref).finally(() => setStarting(null));
  };
  const enterUrl = (): void => {
    const url = window.prompt("URL of a Lineuparr lineup JSON file");
    if (url && url.trim()) start({ kind: "url", url: url.trim() });
  };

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
  }, [showCards, attempt]);

  if (status === "loading") {
    return (
      <section data-testid="StartScreen">
        <Loading />
      </section>
    );
  }

  if (status === "error") {
    return (
      <section data-testid="StartScreen">
        <ErrorState
          message={error ?? "Something went wrong."}
          hint="Start over to open the start screen again."
          retryLabel="Start over"
          onRetry={() => void init({ search: "" })}
        />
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

  if (starting !== null) {
    return (
      <section data-testid="StartScreen">
        <Loading label="Loading the base lineup…" />
      </section>
    );
  }

  return (
    <section data-testid="StartScreen">
      <h1>Lineup Builder</h1>
      <div>
        <article aria-labelledby="start-from-base">
          <h2 id="start-from-base">Start from a base lineup</h2>
          {storeError !== undefined && lastStart.current !== null && (
            <ErrorState
              message={storeError}
              hint="Retry, or pick another base lineup."
              onRetry={() => start(lastStart.current!)}
            />
          )}
          {listError !== null ? (
            <ErrorState
              message={`Could not list base lineups: ${listError}`}
              hint="Check your connection and retry, or paste the address of a lineup file."
              onRetry={() => setAttempt((n) => n + 1)}
            >
              <button type="button" onClick={enterUrl}>
                Enter a URL instead
              </button>
            </ErrorState>
          ) : listing === null ? (
            <Loading label="Loading base lineups…" />
          ) : (
            <ul>
              {listing.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    onClick={() =>
                      start({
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
