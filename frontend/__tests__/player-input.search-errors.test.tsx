import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PlayerInput from "../app/components/PlayerInput";

function jsonResponse(ok: boolean, status: number, body: unknown): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

describe("PlayerInput search errors (A-05)", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_URL = "http://test";
  });

  it("AC-16: network/5xx on live search shows non-blocking message under input, no auto-retry", async () => {
    const user = userEvent.setup();
    let searchCalls = 0;
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.includes("/api/players/search")) {
        searchCalls += 1;
        throw new Error("network");
      }
      return jsonResponse(true, 200, {});
    });

    render(<PlayerInput onGuess={vi.fn()} disabled={false} />);

    await user.type(screen.getByPlaceholderText("Search a player..."), "ma");

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    await waitFor(() => {}, { timeout: 450 }).catch(() => undefined);
    expect(searchCalls).toBe(1);
  });

  it("AC-16: 5xx on live search shows non-blocking message under input", async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.includes("/api/players/search")) {
        return jsonResponse(false, 500, { error: "Internal Server Error" });
      }
      return jsonResponse(true, 200, {});
    });

    render(<PlayerInput onGuess={vi.fn()} disabled={false} />);

    await user.type(screen.getByPlaceholderText("Search a player..."), "ma");

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
  });

  it("AC-16: message clears on next successful search returning [] and [] is not an error", async () => {
    const user = userEvent.setup();
    let searchCalls = 0;
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.includes("/api/players/search")) {
        searchCalls += 1;
        if (searchCalls === 1) throw new Error("network");
        return jsonResponse(true, 200, []);
      }
      return jsonResponse(true, 200, {});
    });

    render(<PlayerInput onGuess={vi.fn()} disabled={false} />);
    const input = screen.getByPlaceholderText("Search a player...");

    await user.type(input, "ma");
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "zz");

    await waitFor(() => {
      expect(screen.queryByText("Something went wrong. Please try again.")).not.toBeInTheDocument();
    });
  });

  it("AC-16: message clears and results show on next successful search with results", async () => {
    const user = userEvent.setup();
    let searchCalls = 0;
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.includes("/api/players/search")) {
        searchCalls += 1;
        if (searchCalls === 1) throw new Error("network");
        return jsonResponse(true, 200, [
          { id: 1, name: "Patrick Mahomes", position: "QB", team: { name: "KC" } },
        ]);
      }
      return jsonResponse(true, 200, {});
    });

    render(<PlayerInput onGuess={vi.fn()} disabled={false} />);
    const input = screen.getByPlaceholderText("Search a player...");

    await user.type(input, "ma");
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "pa");

    await waitFor(() => {
      expect(screen.getByText("Patrick Mahomes")).toBeInTheDocument();
    });
    expect(screen.queryByText("Something went wrong. Please try again.")).not.toBeInTheDocument();
  });
});
