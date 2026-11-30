import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Lineup, Op } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { lineuparrFileText } from "../test/msw/fixtures.ts";
import { resetOverrides, setLatestSha, setRawOverride } from "../test/msw/handlers.ts";
import { LineupBoard } from "./LineupBoard.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const ref: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
};
const fixture = JSON.parse(lineuparrFileText(FILE)!) as Lineup;
const cats = Object.keys(fixture.categories);
const SPORTS = cats[1]!;
const ORIGINAL_ACTIONS = (() => {
  const { applyOp, applyOps } = useStore.getState();
  return { applyOp, applyOps };
})();

/** Replace the store actions with spies that still call through. */
function spy() {
  const applyOp = vi.fn((op: Op) => ORIGINAL_ACTIONS.applyOps([op]));
  const applyOps = vi.fn(ORIGINAL_ACTIONS.applyOps);
  useStore.setState({ applyOp, applyOps });
  return { applyOp, applyOps };
}

let u: ReturnType<typeof userEvent.setup>;

beforeEach(async () => {
  await clear();
  resetStore();
  setClock(() => "2026-03-04");
  u = userEvent.setup();
  setLatestSha("category-dialogs");
  setRawOverride("category-dialogs", `Lineuparr/${FILE}`, fixture);
  await useStore.getState().startFromBase(ref);
  render(<LineupBoard />);
});

afterEach(() => {
  cleanup();
  useStore.setState(ORIGINAL_ACTIONS);
  resetStore();
  resetOverrides();
});

/** The three category dialogs, each opened by its own button. */
const CASES = [
  {
    name: "Add category",
    open: (): Promise<void> => u.click(screen.getByTestId("add-category-top")),
    opener: () => screen.getByTestId("add-category-top"),
    // The last focusable control inside the dialog is Cancel.
    last: () => screen.getByRole("button", { name: "Cancel" }),
    // Focus goes to the name input first.
    first: () => screen.getByRole("textbox", { name: "Category name" }),
  },
  {
    name: `Delete category "${SPORTS}"`,
    open: (): Promise<void> => u.click(screen.getByRole("button", { name: `Delete ${SPORTS}` })),
    opener: () => screen.getByRole("button", { name: `Delete ${SPORTS}` }),
    last: () => screen.getByRole("button", { name: "Cancel" }),
    first: () => screen.getByRole("radio", { name: /^Delete \d+ channels?$/ }),
  },
  {
    name: "Remove Spanish categories",
    open: (): Promise<void> => u.click(screen.getByTestId("remove-spanish")),
    opener: () => screen.getByTestId("remove-spanish"),
    last: () => within(screen.getByTestId("remove-spanish-dialog")).getByRole("button", { name: "Cancel" }),
    first: () => within(screen.getByTestId("remove-spanish-dialog")).getByRole("button", { name: /^Remove \d+ categories$/ }),
  },
] as const;

describe("category dialogs use the shared Modal", () => {
  it.each(CASES)("$name: the dialog is inside the modal backdrop", async (c) => {
    await c.open();
    const dialog = screen.getByRole("dialog");
    expect(dialog.closest(".modal-backdrop")).not.toBeNull();
  });

  it.each(CASES)("$name: focus moves into the dialog on open", async (c) => {
    await c.open();
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(c.first());
  });

  it.each(CASES)("$name: Tab from the last control wraps to the first", async (c) => {
    await c.open();
    act(() => c.last().focus());
    await u.tab();
    expect(document.activeElement).toBe(c.first());
  });

  it.each(CASES)("$name: Esc closes it, applies nothing, and returns focus to the opener", async (c) => {
    const { applyOp, applyOps } = spy();
    await c.open();
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(applyOp).not.toHaveBeenCalled();
    expect(applyOps).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(c.opener());
  });
});

describe("category dialogs still work", () => {
  it("Add category: Esc does not add a category", async () => {
    const { applyOp } = spy();
    await u.click(screen.getByTestId("add-category-top"));
    await u.type(screen.getByRole("textbox", { name: "Category name" }), "Scratch");
    await u.keyboard("{Escape}");
    expect(applyOp).not.toHaveBeenCalled();
    expect(screen.queryByTestId("category-Scratch")).not.toBeInTheDocument();
  });

  it("clicking the backdrop does not close the dialog", async () => {
    await u.click(screen.getByTestId("add-category-top"));
    const backdrop = screen.getByRole("dialog").closest(".modal-backdrop") as HTMLElement;
    await u.click(backdrop);
    expect(screen.getByRole("dialog", { name: "Add category" })).toBeInTheDocument();
  });
});
