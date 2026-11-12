import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

vi.stubGlobal("fetch", vi.fn());

beforeEach(() => {
  vi.mocked(fetch).mockReset();
  vi.stubGlobal(
    "alert",
    vi.fn(() => {
      throw new Error("alert() must not be used");
    }),
  );
});

afterEach(() => {
  cleanup();
});
