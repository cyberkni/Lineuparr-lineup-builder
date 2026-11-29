import { useEffect, useRef, useState } from "react";
import type { Issue } from "../core/export/validate.ts";
import { useStore } from "../state/store.ts";

/** Save `text` to the user's disk as `fileName` via a Blob and an object URL. */
export function downloadText(fileName: string, text: string, mime = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Modal frame: focus moves in, Tab is trapped, Esc closes, focus returns on close. */
export function Modal({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? ref.current)?.focus();
    return () => previous?.focus?.();
  }, []);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const firstEl = items[0]!;
    const lastEl = items[items.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === firstEl || !ref.current.contains(active))) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && (active === lastEl || !ref.current.contains(active))) {
      e.preventDefault();
      firstEl.focus();
    }
  };
  return (
    <div
      className="modal-backdrop"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.4)",
        display: "grid",
        placeItems: "center",
        zIndex: 100,
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        style={{ background: "Canvas", color: "CanvasText", padding: "1rem", maxWidth: "36rem", width: "90vw", maxHeight: "80vh", overflow: "auto", borderRadius: 8 }}
      >
        {children}
      </div>
    </div>
  );
}

function IssueList({ title, issues }: { title: string; issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <section>
      <h3>{title}</h3>
      <ul aria-label={title}>
        {issues.map((i, n) => (
          <li key={`${i.code}-${n}`}>{i.message}</li>
        ))}
      </ul>
    </section>
  );
}

export function DownloadDialog({ onClose }: { onClose: () => void }) {
  const exported = useStore((s) => s.derived.exported);
  const { errors, warnings } = useStore((s) => s.derived.validation);
  const fileName = useStore((s) => s.recipe?.meta.fileName ?? "lineup.json");
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");

  const blocked = errors.length > 0 || exported === null;
  const text = exported ? `${JSON.stringify(exported, null, 2)}\n` : "";

  const download = () => {
    if (blocked) return;
    downloadText(fileName, text);
    onClose();
  };
  const copy = async () => {
    if (blocked) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <Modal label="Download lineup" onClose={onClose}>
      <h2>Download lineup</h2>
      {exported === null && errors.length === 0 && (
        <p role="status">Station data is still loading, so the lineup is not complete yet.</p>
      )}
      <IssueList title="Errors" issues={errors} />
      <IssueList title="Warnings" issues={warnings} />
      {errors.length === 0 && warnings.length === 0 && exported !== null && (
        <p>No problems found.</p>
      )}
      <div>
        <button type="button" onClick={download} disabled={blocked}>
          {warnings.length > 0 ? "Download anyway" : "Download"}
        </button>{" "}
        <button type="button" onClick={() => void copy()} disabled={blocked}>
          Copy JSON
        </button>{" "}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <p role="status">
        {copied === "ok" ? "Copied" : copied === "failed" ? "Copy failed. Use Download instead." : ""}
      </p>
    </Modal>
  );
}
