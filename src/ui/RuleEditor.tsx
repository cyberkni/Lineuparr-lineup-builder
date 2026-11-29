import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { expandPresets } from "../core/regions/filter.ts";
import type { Region, Rule } from "../core/types.ts";
import { useStore } from "../state/store.ts";

const FIELDS: Rule["field"][] = ["language", "network", "category", "callsign"];
const ACTIONS: Rule["action"][] = ["exclude", "include"];

const parseMatch = (text: string): string[] =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");

type RowProps = {
  id: string;
  index: number;
  count: number;
  rule: Rule;
  onChange: (rule: Rule) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
};

function RuleRow({ id, index, count, rule, onChange, onMove, onRemove }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const n = index + 1;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid="RuleRow"
    >
      <button type="button" aria-label={`Drag rule ${n}`} {...attributes} {...listeners}>
        ⠿
      </button>
      <span>Rule {n}</span>{" "}
      <select
        aria-label={`Rule ${n} action`}
        value={rule.action}
        onChange={(e) => onChange({ ...rule, action: e.target.value as Rule["action"] })}
      >
        {ACTIONS.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>{" "}
      <select
        aria-label={`Rule ${n} field`}
        value={rule.field}
        onChange={(e) => onChange({ ...rule, field: e.target.value as Rule["field"] })}
      >
        {FIELDS.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>{" "}
      <div>
        <input
          key={rule.match.join("\u0000")}
          type="text"
          aria-label={`Rule ${n} match`}
          placeholder="comma-separated"
          defaultValue={rule.match.join(", ")}
          onBlur={(e) => {
            const match = parseMatch(e.target.value);
            if (match.join("\u0000") !== rule.match.join("\u0000")) onChange({ ...rule, match });
          }}
        />
        <span role="group" aria-label={`Rule ${n} actions`}>
          <button
            type="button"
            aria-label={`Move rule ${n} up`}
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={`Move rule ${n} down`}
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            ↓
          </button>
          <button type="button" aria-label={`Remove rule ${n}`} onClick={onRemove}>
            Remove
          </button>
        </span>
      </div>
    </li>
  );
}

export function RuleEditor({ region }: { region: Region }) {
  const updateRegion = useStore((s) => s.updateRegion);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const rules = region.rules;
  const ids = rules.map((_, i) => `${region.id}-rule-${i}`);
  const setRules = (next: Rule[]) => updateRegion(region.id, { rules: next });
  const move = (from: number, to: number) => {
    if (from < 0 || to < 0 || to >= rules.length || from === to) return;
    setRules(arrayMove(rules, from, to));
  };

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    move(ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
  };

  return (
    <div data-testid="RuleEditor">
      <h4>Rules</h4>
      {rules.length === 0 ? (
        <p>No rules.</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol>
              {rules.map((rule, i) => (
                <RuleRow
                  key={ids[i]}
                  id={ids[i]!}
                  index={i}
                  count={rules.length}
                  rule={rule}
                  onChange={(r) => setRules(rules.map((x, j) => (j === i ? r : x)))}
                  onMove={(to) => move(i, to)}
                  onRemove={() => setRules(rules.filter((_, j) => j !== i))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <button
        type="button"
        onClick={() => setRules([...rules, { action: "exclude", field: "network", match: [] }])}
      >
        Add rule
      </button>{" "}
      <span role="group" aria-label="Presets">
        Presets:{" "}
        <button type="button" onClick={() => setRules([...rules, ...expandPresets("no-spanish")])}>
          No Spanish
        </button>
      </span>
      <div>
        <label>
          <input
            type="checkbox"
            checked={region.dedupeByNetwork}
            onChange={(e) => updateRegion(region.id, { dedupeByNetwork: e.target.checked })}
          />{" "}
          Dedupe by network
        </label>{" "}
        <label>
          <input
            type="checkbox"
            checked={region.showLowPower === true}
            onChange={(e) => updateRegion(region.id, { showLowPower: e.target.checked })}
          />{" "}
          Show low-power
        </label>
      </div>
    </div>
  );
}
