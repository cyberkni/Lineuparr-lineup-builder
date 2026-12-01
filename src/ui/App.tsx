import { useEffect } from "react";
import { useStore } from "../state/store.ts";
import { BaseUpdatedBanner } from "./BaseUpdatedBanner.tsx";
import { HistoryPanel } from "./HistoryPanel.tsx";
import { LineupBoard } from "./LineupBoard.tsx";
import { NeedsAttention } from "./NeedsAttention.tsx";
import { RegionsDrawer } from "./RegionsDrawer.tsx";
import { StartScreen } from "./StartScreen.tsx";
import { StatusChips } from "./StatusChips.tsx";
import { TopBar } from "./TopBar.tsx";

export function App() {
  const recipe = useStore((s) => s.recipe);

  useEffect(() => {
    try {
      void Promise.resolve(useStore.getState().init()).catch(() => {});
    } catch {
      // stubs throw until LB-32 lands
    }
  }, []);

  if (recipe === null) return <StartScreen />;

  return (
    <div className="app">
      <TopBar />
      <StatusChips />
      <BaseUpdatedBanner />
      <NeedsAttention />
      <HistoryPanel />
      <div className="app-body">
        <LineupBoard />
        <RegionsDrawer />
      </div>
    </div>
  );
}
