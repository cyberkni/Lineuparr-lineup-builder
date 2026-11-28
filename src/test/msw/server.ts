import { setupServer } from "msw/node";
import { afterEach } from "vitest";
import { handlers, resetOverrides } from "./handlers.ts";

/** Listening (with onUnhandledRequest: "error") is done by src/test/setup.ts. */
export const server = setupServer(...handlers);

afterEach(() => {
  resetOverrides();
});
