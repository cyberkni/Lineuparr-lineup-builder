import { useEffect, useRef, useState } from "react";
import { LineupSchema } from "../core/schemas.ts";
import type { BaseRef } from "../core/types.ts";
import { type BaseListing, listBaseLineups } from "../data/sources.ts";
import { useStore } from "../state/store.ts";
import { ErrorState, plural } from "./states/index.tsx";

const CURRENT = "__current";
const FROM_URL = "__url";
const UPLOAD = "__upload";
const REPO = "PiratesIRC/Dispatcharr-Lineuparr-Plugin" as const;

export async function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

export function BasePicker() {
  const recipe = useStore((s) => s.recipe);
  const base = useStore((s) => s.base);
  const changeBase = useStore((s) => s.changeBase);
  const [listing, setListing] = useState<BaseListing[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [attempt, setAttempt] = useState(0);
  const storeError = useStore((s) => s.error);
  const [lastRef, setLastRef] = useState<BaseRef | null>(null);

  useEffect(() => {
    let cancelled = false;
    listBaseLineups().then(
      (items) => {
        if (cancelled) return;
        setListing(items);
        setListError(null);
      },
      (e: unknown) => {
        if (!cancelled) setListError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const ref = recipe?.base;
  const opCount = recipe?.ops.length ?? 0;

  const apply = (next: BaseRef) => {
    if (opCount > 0) {
      const ok = window.confirm(
        `Replay ${plural(opCount, "edit")} on the new base? Edits that no longer fit will be listed under Needs attention.`,
      );
      if (!ok) return;
    }
    setError(null);
    setLastRef(next);
    void changeBase(next);
  };

  const enterUrl = () => {
    const url = window.prompt("URL of a Lineuparr lineup JSON file");
    if (url && url.trim()) apply({ kind: "url", url: url.trim() });
  };

  const onSelect = (value: string) => {
    if (value === CURRENT) return;
    if (value === FROM_URL) {
      enterUrl();
      return;
    }
    if (value === UPLOAD) {
      fileRef.current?.click();
      return;
    }
    if (ref?.kind === "repo" && ref.path === value) return;
    apply({ kind: "repo", repo: REPO, path: value, ref: "main" });
  };

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = LineupSchema.safeParse(JSON.parse(await readFileText(file)));
      if (!parsed.success) {
        setError(`${file.name} is not a valid lineup file.`);
        return;
      }
      apply({ kind: "embedded", lineup: parsed.data });
    } catch {
      setError(`${file.name} is not valid JSON.`);
    }
  };

  const inListing = ref?.kind === "repo" && listing.some((l) => l.path === ref.path);
  const value = ref?.kind === "repo" ? ref.path : CURRENT;
  const currentLabel =
    ref?.kind === "repo"
      ? ref.path.replace(/^.*\//, "")
      : ref?.kind === "url"
        ? "URL base"
        : "Uploaded file";
  const channelCount = base ? Object.values(base.categories).reduce((n, c) => n + c.length, 0) : 0;

  return (
    <div data-testid="BasePicker">
      <label>
        Base lineup{" "}
        <select value={value} onChange={(e) => onSelect(e.target.value)}>
          {!inListing && <option value={value}>{currentLabel}</option>}
          {listing.map((l) => (
            <option key={l.path} value={l.path}>
              {l.label} ({l.cc})
            </option>
          ))}
          <option value={FROM_URL}>From URL…</option>
          <option value={UPLOAD}>Upload…</option>
        </select>
      </label>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        aria-label="Upload base lineup file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void onUpload(f);
        }}
      />
      {base && (
        <span aria-label="Current base">
          {" "}
          {base.package ?? "Unnamed"}
          {base.date ? ` · ${base.date}` : ""} · {plural(channelCount, "channel")}
        </span>
      )}
      {listError !== null && (
        <ErrorState
          message={`Could not list base lineups: ${listError}`}
          hint="Check your connection and retry, or paste the address of a lineup file."
          onRetry={() => setAttempt((n) => n + 1)}
        >
          <button type="button" onClick={enterUrl}>
            Enter a URL instead
          </button>
        </ErrorState>
      )}
      {storeError !== undefined && recipe !== null && (
        <ErrorState
          message={`Could not load that base lineup: ${storeError}`}
          hint="Your edits are unchanged. Retry, or choose another base."
          {...(lastRef !== null ? { onRetry: () => void changeBase(lastRef) } : {})}
        />
      )}
      {error && <div role="alert">{error}</div>}
    </div>
  );
}
