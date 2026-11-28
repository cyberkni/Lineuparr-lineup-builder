import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Recipe } from "../core/types.ts";
import { useStore } from "../state/store.ts";
import { App } from "./App.tsx";

const recipe: Recipe = {
  schema: "lineup-builder/recipe@1",
  meta: { package: "Mine", fileName: "US_Mine_lineup.json" },
  base: {
    kind: "repo",
    repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin",
    path: "Lineuparr/US_Default_lineup.json",
    ref: "main",
  },
  ops: [],
  regions: [],
  regionPlacement: "end",
};

afterEach(() => {
  cleanup();
  useStore.setState({ recipe: null });
});

describe("App placeholders", () => {
  it("renders StartScreen when there is no recipe", () => {
    useStore.setState({ recipe: null });
    render(<App />);
    expect(screen.getByTestId("StartScreen")).toBeInTheDocument();
    expect(screen.queryByTestId("TopBar")).not.toBeInTheDocument();
  });

  it("renders the five board placeholders with a recipe", () => {
    useStore.setState({ recipe });
    render(<App />);
    for (const id of [
      "TopBar",
      "StatusChips",
      "BaseUpdatedBanner",
      "NeedsAttention",
      "LineupBoard",
      "RegionsDrawer",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.queryByTestId("StartScreen")).not.toBeInTheDocument();
  });
});
