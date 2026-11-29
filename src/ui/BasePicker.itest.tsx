import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef } from "../core/types.ts";
import { resetStore, useStore } from "../state/store.ts";
import { lineuparrFileText, source } from "../test/msw/fixtures.ts";
import { BasePicker } from "./BasePicker.tsx";

const repo = (file: string): BaseRef => ({
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${file}`,
  ref: "main",
  sha: source.lineuparrSha,
});

const ALL = "Lineuparr/US_Verizon-FIOS-All-11743_lineup.json";

beforeEach(async () => {
  await clear();
  localStorage.clear();
  resetStore();
  await useStore.getState().startFromBase(repo("US_Verizon-FIOS_lineup.json"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetStore();
});

async function pickerSelect(): Promise<HTMLElement> {
  render(<BasePicker />);
  const select = screen.getByRole("combobox", { name: /base lineup/i });
  await waitFor(() => expect(within(select).getAllByRole("option").length).toBeGreaterThan(4));
  return select;
}

describe("BasePicker", () => {
  it("lists US files first and shows package, date and channel count", async () => {
    const select = await pickerSelect();
    const labels = within(select)
      .getAllByRole("option")
      .map((o) => o.textContent ?? "");
    const firstNonUs = labels.findIndex((l) => !l.endsWith("(US)") && !l.endsWith("…"));
    const lastUs = labels.map((l) => l.endsWith("(US)")).lastIndexOf(true);
    expect(lastUs).toBeGreaterThanOrEqual(0);
    expect(firstNonUs).toBeGreaterThan(lastUs);
    expect(labels).toContain("From URL…");
    expect(labels).toContain("Upload…");
    const info = screen.getByLabelText("Current base");
    expect(info).toHaveTextContent("Verizon The Most Fios TV");
    expect(info).toHaveTextContent("2026-04-05");
    expect(info).toHaveTextContent("202 channels");
  });

  it("selecting a file with existing ops asks to replay, and cancelling changes nothing", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    const select = await pickerSelect();
    await userEvent.selectOptions(select, ALL);
    expect(confirm).toHaveBeenCalledWith(
      "Replay 1 edits on the new base? Edits that no longer fit will be listed under Needs attention.",
    );
    expect(useStore.getState().recipe?.base).toMatchObject({
      path: "Lineuparr/US_Verizon-FIOS_lineup.json",
    });
  });

  it("confirming switches the base and keeps the ops", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    const select = await pickerSelect();
    await userEvent.selectOptions(select, ALL);
    await waitFor(() =>
      expect(useStore.getState().recipe?.base).toMatchObject({ path: ALL }),
    );
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("selecting a file without ops changes the base without asking", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const select = await pickerSelect();
    await userEvent.selectOptions(select, ALL);
    await waitFor(() =>
      expect(useStore.getState().recipe?.base).toMatchObject({ path: ALL }),
    );
    expect(confirm).not.toHaveBeenCalled();
  });

  it("uploading a lineup file sets an embedded base and shows its channel count", async () => {
    render(<BasePicker />);
    const text = lineuparrFileText("US_Verizon-FIOS-All-11743_lineup.json")!;
    const expected = Object.values(
      (JSON.parse(text) as { categories: Record<string, unknown[]> }).categories,
    ).reduce((n, c) => n + c.length, 0);
    const file = new File([text], "mine.json", { type: "application/json" });
    await userEvent.upload(screen.getByLabelText("Upload base lineup file"), file);
    await waitFor(() => expect(useStore.getState().recipe?.base.kind).toBe("embedded"));
    expect(screen.getByLabelText("Current base")).toHaveTextContent(`${expected} channels`);
  });

  it("rejects an upload that is not a lineup", async () => {
    render(<BasePicker />);
    const file = new File(["not json"], "bad.json", { type: "application/json" });
    await userEvent.upload(screen.getByLabelText("Upload base lineup file"), file);
    expect(await screen.findByRole("alert")).toHaveTextContent("bad.json");
    expect(useStore.getState().recipe?.base.kind).toBe("repo");
  });

  it("From URL asks for a URL and switches to a url base", async () => {
    vi.spyOn(window, "prompt").mockReturnValue(
      `https://raw.githubusercontent.com/PiratesIRC/Dispatcharr-Lineuparr-Plugin/${source.lineuparrSha}/${ALL}`,
    );
    const select = await pickerSelect();
    await userEvent.selectOptions(select, "From URL…");
    await waitFor(() => expect(useStore.getState().recipe?.base.kind).toBe("url"));
  });
});
