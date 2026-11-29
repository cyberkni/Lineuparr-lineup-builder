import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseRef } from "../core/types.ts";
import { resetStore, useStore } from "../state/store.ts";
import { source } from "../test/msw/fixtures.ts";
import { TopBar, recipeFileName } from "./TopBar.tsx";

const FILE = "US_Verizon-FIOS_lineup.json";
const repo: BaseRef = {
  kind: "repo",
  repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
  path: `Lineuparr/${FILE}`,
  ref: "main",
  sha: source.lineuparrSha,
};

/** Capture what the app "downloads" without touching the browser. */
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

beforeEach(async () => {
  await clear();
  localStorage.clear();
  resetStore();
  await useStore.getState().startFromBase(repo);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetStore();
});

describe("recipeFileName", () => {
  it("strips _lineup.json and adds .lineup-recipe.json", () => {
    expect(recipeFileName("US_Mine_lineup.json")).toBe("US_Mine.lineup-recipe.json");
  });
});

describe("TopBar", () => {
  it("renders with a recipe but no base without crashing", () => {
    useStore.setState({
      recipe: { ...useStore.getState().recipe!, ops: [] },
      base: null,
    });
    render(<TopBar />);
    expect(screen.getByTestId("TopBar")).toBeInTheDocument();
  });

  it("shows an inline error for an invalid file name and clears it for a valid one", async () => {
    render(<TopBar />);
    const input = screen.getByLabelText("Output file name");
    await userEvent.clear(input);
    await userEvent.type(input, "my lineup.json");
    expect(screen.getByRole("alert")).toHaveTextContent(
      'File name "my lineup.json" must look like CC_Provider_lineup.json, for example US_Dan-Custom_lineup.json.',
    );
    await userEvent.tab();
    expect(useStore.getState().recipe?.meta.fileName).toBe("my lineup.json");
    await userEvent.clear(input);
    await userEvent.type(input, "US_Mine_lineup.json");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.tab();
    expect(useStore.getState().recipe?.meta.fileName).toBe("US_Mine_lineup.json");
  });

  it("package name edits the store on blur", async () => {
    render(<TopBar />);
    const input = screen.getByLabelText("Package name");
    await userEvent.clear(input);
    await userEvent.type(input, "Fresh");
    await userEvent.tab();
    expect(useStore.getState().recipe?.meta.package).toBe("Fresh");
  });

  it("importing garbage shows an error and leaves the recipe unchanged", async () => {
    render(<TopBar />);
    const before = useStore.getState().recipe;
    const file = new File(["{ nope"], "bad.json", { type: "application/json" });
    await userEvent.upload(screen.getByLabelText("Recipe file"), file);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent?.length).toBeGreaterThan(0);
    expect(useStore.getState().recipe).toBe(before);
  });

  it("imports a valid recipe", async () => {
    render(<TopBar />);
    const text = useStore.getState().exportRecipeText();
    const other = text.replace("Verizon", "Imported");
    await userEvent.upload(
      screen.getByLabelText("Recipe file"),
      new File([other], "r.json", { type: "application/json" }),
    );
    await waitFor(() => expect(useStore.getState().canUndo).toBe(true));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("exports the recipe under the derived name", async () => {
    const saved = captureDownloads();
    useStore.getState().setMeta({ fileName: "US_Mine_lineup.json" });
    render(<TopBar />);
    await userEvent.click(screen.getByRole("button", { name: "Export recipe" }));
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe("US_Mine.lineup-recipe.json");
    expect(await saved[0]!.blob.text()).toBe(useStore.getState().exportRecipeText());
  });

  it("undo and redo buttons follow canUndo and canRedo", async () => {
    render(<TopBar />);
    const undo = screen.getByRole("button", { name: "Undo" });
    const redo = screen.getByRole("button", { name: "Redo" });
    expect(undo).toBeDisabled();
    expect(redo).toBeDisabled();
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    await waitFor(() => expect(undo).toBeEnabled());
    await userEvent.click(undo);
    expect(useStore.getState().recipe?.ops).toHaveLength(0);
    expect(redo).toBeEnabled();
    await userEvent.click(redo);
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("Ctrl+Z undoes, Ctrl+Shift+Z redoes", async () => {
    render(<TopBar />);
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(useStore.getState().recipe?.ops).toHaveLength(0);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("Ctrl+Z inside the file-name input does not undo", async () => {
    render(<TopBar />);
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    await userEvent.click(screen.getByLabelText("Output file name"));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("Ctrl+Z inside a contenteditable element does not undo", async () => {
    render(
      <>
        <TopBar />
        <div contentEditable suppressContentEditableWarning data-testid="ce" tabIndex={0}>
          x
        </div>
      </>,
    );
    useStore.getState().applyOp({ op: "addCategory", name: "Mine" });
    screen.getByTestId("ce").focus();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(useStore.getState().recipe?.ops).toHaveLength(1);
  });

  it("disables Download while region data is not loaded (exported is null)", () => {
    const recipe = useStore.getState().recipe!;
    useStore.setState({
      recipe: {
        ...recipe,
        regions: [
          {
            id: "r1",
            zip: "07036",
            category: "NYC",
            numberStart: 9000,
            rules: [],
            preferNetwork: {},
            dedupeByNetwork: true,
            includeSubchannels: [],
            excludeStations: [],
          },
        ],
      },
      derived: { ...useStore.getState().derived, exported: null },
    });
    render(<TopBar />);
    expect(screen.getByRole("button", { name: "Download lineup" })).toBeDisabled();
    expect(screen.getByText(/station data/i)).toBeInTheDocument();
  });
});
