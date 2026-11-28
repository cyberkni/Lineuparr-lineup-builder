import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll } from "vitest";

// LB-19 creates src/test/msw/server.ts; until then this glob matches nothing.
const mswModules = import.meta.glob<{
  server: { listen(o: object): void; resetHandlers(): void; close(): void };
}>("./msw/server.ts", { eager: true });
const server = Object.values(mswModules)[0]?.server;

if (server) {
  beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
}
