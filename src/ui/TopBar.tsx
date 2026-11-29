import { useEffect, useRef, useState } from "react";
import { FILE_NAME_RE } from "../core/export/validate.ts";
import { useStore } from "../state/store.ts";
import { BasePicker, readFileText } from "./BasePicker.tsx";
import { DownloadDialog, downloadText } from "./DownloadDialog.tsx";
import { useShortcuts } from "./useShortcuts.ts";

export const badFileNameMessage = (name: string): string =>
  `File name "${name}" must look like CC_Provider_lineup.json, for example US_Dan-Custom_lineup.json.`;

/** `US_Mine_lineup.json` becomes `US_Mine.lineup-recipe.json`. */
export function recipeFileName(fileName: string): string {
  return `${fileName.replace(/_lineup\.json$/, "")}.lineup-recipe.json`;
}

/** Text input that edits a draft and commits to the store on blur or Enter (one undo step). */
function MetaInput({
  label,
  value,
  onCommit,
  validate,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  validate?: (v: string) => string | null;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const error = validate?.(draft) ?? null;
  return (
    <label>
      {label}{" "}
      <input
        type="text"
        value={draft}
        aria-invalid={error ? true : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onCommit(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft !== value) onCommit(draft);
        }}
      />
      {error && <span role="alert"> {error}</span>}
    </label>
  );
}

export function TopBar() {
  useShortcuts();
  const recipe = useStore((s) => s.recipe);
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const exported = useStore((s) => s.derived.exported);
  const iptvError = useStore((s) => s.iptvError);
  const staticError = useStore((s) => s.staticError);
  const [importError, setImportError] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const meta = recipe?.meta;

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    let text: string;
    try {
      text = await readFileText(file);
    } catch {
      setImportError(`Could not read ${file.name}.`);
      return;
    }
    const res = await useStore.getState().importRecipe(text);
    setImportError(res.ok ? null : res.error);
  };

  const onExport = () => {
    if (!meta) return;
    downloadText(recipeFileName(meta.fileName), useStore.getState().exportRecipeText());
  };

  const downloadNote =
    exported === null && recipe && recipe.regions.length > 0
      ? iptvError || staticError
        ? "Station data failed to load, so regions cannot be included yet."
        : "Loading station data for the regions…"
      : null;

  return (
    <section data-testid="TopBar" aria-label="Top bar">
      {recipe && meta && (
        <>
          <BasePicker />
          <MetaInput
            label="Package name"
            value={meta.package}
            onCommit={(v) => useStore.getState().setMeta({ package: v })}
          />
          <MetaInput
            label="Output file name"
            value={meta.fileName}
            validate={(v) => (FILE_NAME_RE.test(v) ? null : badFileNameMessage(v))}
            onCommit={(v) => useStore.getState().setMeta({ fileName: v })}
          />
          <button type="button" onClick={() => useStore.getState().undo()} disabled={!canUndo}>
            Undo
          </button>
          <button type="button" onClick={() => useStore.getState().redo()} disabled={!canRedo}>
            Redo
          </button>
          <button type="button" onClick={() => importRef.current?.click()}>
            Import recipe
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            aria-label="Recipe file"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              void onImport(f);
            }}
          />
          <button type="button" onClick={onExport}>
            Export recipe
          </button>
          <button
            type="button"
            onClick={() => setDialog(true)}
            disabled={exported === null}
            aria-describedby={downloadNote ? "download-note" : undefined}
          >
            Download lineup
          </button>
          {downloadNote && <span id="download-note"> {downloadNote}</span>}
          {importError && <div role="alert">{importError}</div>}
          {dialog && <DownloadDialog onClose={() => setDialog(false)} />}
        </>
      )}
    </section>
  );
}
