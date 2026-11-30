import { useState, type ReactNode } from "react";
import { Modal } from "./DownloadDialog.tsx";

/**
 * The shared Modal (fixed backdrop, focus in and back, Tab trap, Esc closes). Modal owns the
 * role="dialog" element; the test id sits on a wrapper inside it.
 */
function Shell({
  title,
  testId,
  onCancel,
  children,
}: {
  title: string;
  testId: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Modal label={title} onClose={onCancel}>
      <div data-testid={testId}>
        <h2>{title}</h2>
        {children}
      </div>
    </Modal>
  );
}

export function AddCategoryDialog({
  position,
  existing,
  onAdd,
  onCancel,
}: {
  position: "top" | "bottom";
  existing: string[];
  onAdd: (name: string, position: "top" | "bottom") => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = (): void => {
    const n = name.trim();
    if (n === "") return setError("Enter a category name");
    if (existing.includes(n)) return setError("A category with this name already exists");
    onAdd(n, position);
  };
  return (
    <Shell title="Add category" testId="add-category-dialog" onCancel={onCancel}>
      <input
        aria-label="Category name"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      {error !== null && <p role="alert">{error}</p>}
      <button type="button" onClick={submit}>
        Add
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </Shell>
  );
}

export function RemoveSpanishDialog({
  names,
  onConfirm,
  onCancel,
}: {
  names: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Shell title="Remove Spanish categories" testId="remove-spanish-dialog" onCancel={onCancel}>
      <p>These categories and their channels will be removed:</p>
      <ul>
        {names.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <button type="button" onClick={onConfirm}>
        {`Remove ${names.length} categories`}
      </button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </Shell>
  );
}
