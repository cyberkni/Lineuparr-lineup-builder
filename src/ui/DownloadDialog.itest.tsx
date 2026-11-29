import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef, Lineup } from "../core/types.ts";
import { resetStore, setClock, useStore } from "../state/store.ts";
import { source } from "../test/msw/fixtures.ts";
import { setRawOverride } from "../test/msw/handlers.ts";
import { TopBar } from "./TopBar.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const repo: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
  sha: source.lineuparrSha,
};

function captureDownloads() {
  const saved: { name: string; blob: Blob }[] = [];
  const blobs = new Map<string, Blob>();
  let n = 0;
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    const url = `blob:test/${n++}`;
    blobs.set(url, b as Blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return saved;
}

async function start(base?: unknown): Promise<void> {
  if (base !== undefined) setRawOverride(source.lineuparrSha, repo.kind === "repo" ? repo.path : "", base);
  await useStore.getState().startFromBase(repo);
  useStore.getState().setMeta({ fileName: "US_Mine_lineup.json" });
}

beforeEach(async () => {
  await clear();
  localStorage.clear();
  resetStore();
  setClock(() => "2026-11-29");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetStore();
});

describe("DownloadDialog", () => {
  it("is blocked by an empty category, listing the error", async () => {
    await start();
    useStore.getState().applyOp({ op: "addCategory", name: "Hollow" });
    const saved = captureDownloads();
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: "Download lineup" }));
    const dialog = screen.getByRole("dialog", { name: "Download lineup" });
    expect(dialog).toHaveTextContent("Hollow");
    expect(screen.getByRole("list", { name: "Errors" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Download( anyway)?$/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Copy JSON" })).toBeDisabled();
    expect(saved).toHaveLength(0);
  });

  it("with only a duplicate-number warning, lists it and downloads anyway under meta.fileName", async () => {
    const lineup: Lineup = {
      package: "Dupes",
      categories: {
        News: [{ name: "Alpha", number: 5 }],
        Sports: [{ name: "Beta", number: 5 }],
      },
    };
    await start(lineup);
    const saved = captureDownloads();
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: "Download lineup" }));
    expect(screen.queryByRole("list", { name: "Errors" })).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Warnings" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download anyway" }));
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe("US_Mine_lineup.json");
    const exported = useStore.getState().derived.exported;
    expect(await saved[0]!.blob.text()).toBe(`${JSON.stringify(exported, null, 2)}\n`);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("downloads a clean lineup and copies the same JSON", async () => {
    await start({ package: "Clean", categories: { News: [{ name: "Alpha", number: 5 }] } });
    const saved = captureDownloads();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: "Download lineup" }));
    const exported = useStore.getState().derived.exported;
    const text = `${JSON.stringify(exported, null, 2)}\n`;
    await userEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
    expect(writeText).toHaveBeenCalledWith(text);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(saved).toHaveLength(1);
    expect(await saved[0]!.blob.text()).toBe(text);
  });

  it("closes on Escape and keeps focus inside while open", async () => {
    await start();
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: "Download lineup" }));
    const dialog = screen.getByRole("dialog");
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
