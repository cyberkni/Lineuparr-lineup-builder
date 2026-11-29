import { useEffect, useState, type ReactNode } from "react";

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
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <h2>{title}</h2>
      {children}
    </div>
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
        autoFocus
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

export function DeleteCategoryDialog({
  name,
  count,
  targets,
  onConfirm,
  onCancel,
}: {
  name: string;
  count: number;
  targets: string[];
  onConfirm: (channels: "delete" | { moveTo: string }) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<"delete" | "move">("delete");
  const [dest, setDest] = useState(targets[0] ?? "");
  return (
    <Shell title={`Delete category "${name}"`} testId="delete-category-dialog" onCancel={onCancel}>
      <label>
        <input
          type="radio"
          name="delete-mode"
          checked={mode === "delete"}
          onChange={() => setMode("delete")}
        />
        {`Delete ${count === 1 ? "1 channel" : `${count} channels`}`}
      </label>
      <label>
        <input
          type="radio"
          name="delete-mode"
          checked={mode === "move"}
          disabled={targets.length === 0}
          onChange={() => setMode("move")}
        />
        Move them to
      </label>
      <select
        aria-label="Move channels to"
        value={dest}
        disabled={mode !== "move"}
        onChange={(e) => setDest(e.target.value)}
      >
        {targets.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => onConfirm(mode === "delete" ? "delete" : { moveTo: dest })}
      >
        Delete category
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
