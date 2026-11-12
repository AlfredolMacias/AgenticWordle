import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GamePage from "../app/game/page";

type MockResponseInit = {
  ok: boolean;
  status: number;
  body: unknown;
};

function jsonResponse({ ok, status, body }: MockResponseInit): Response {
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

function installFetchMock(handlers: {
  start?: (init?: RequestInit) => Response | Promise<Response> | "reject";
  guess?: (init?: RequestInit) => Response | Promise<Response> | "reject";
  search?: (url: string) => Response | Promise<Response> | "reject";
}) {
  vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    if (url.includes("/api/game/start")) {
      if (!handlers.start) return jsonResponse({ ok: true, status: 200, body: { id: 1 } });
      const r = handlers.start(init);
      if (r === "reject") throw new Error("network");
      return r;
    }
    if (url.includes("/api/players/search")) {
      if (!handlers.search) return jsonResponse({ ok: true, status: 200, body: [] });
      const r = handlers.search(url);
      if (r === "reject") throw new Error("network");
      return r;
    }
    if (url.includes("/guess")) {
      if (!handlers.guess) return jsonResponse({ ok: false, status: 500, body: { error: "Internal Server Error" } });
      const r = handlers.guess(init);
      if (r === "reject") throw new Error("network");
      return r;
    }
    return jsonResponse({ ok: true, status: 200, body: {} });
  });
}

async function renderStartedGame(handlers: Parameters<typeof installFetchMock>[0] = {}) {
  installFetchMock({
    start: () => jsonResponse({ ok: true, status: 200, body: { id: 42 } }),
    ...handlers,
  });
  render(<GamePage />);
  await waitFor(() => {
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      expect.stringContaining("/api/game/start"),
      expect.anything(),
    );
  });
}

async function submitGuessBySearchSelection(user: ReturnType<typeof userEvent.setup>) {
  const input = screen.getByPlaceholderText("Search a player...");
  await user.type(input, "ma");
  await waitFor(() => {
    expect(screen.getByText("Patrick Mahomes")).toBeInTheDocument();
  });
  await user.click(screen.getByText("Patrick Mahomes"));
}

const mahomesResult = {
  id: 1,
  name: "Patrick Mahomes",
  position: "QB",
  team: { name: "KC" },
};

describe("GamePage guess errors (A-02, A-03, A-04)", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_URL = "http://test";
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("AC-10: 404 Game not found shows exact message, single New Game button, no blank page, no appended error", async () => {
    const user = userEvent.setup();
    let startCalls = 0;
    installFetchMock({
      start: () => {
        startCalls += 1;
        return jsonResponse({ ok: true, status: 200, body: { id: 42 } });
      },
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => jsonResponse({ ok: false, status: 404, body: { error: "Game not found" } }),
    });
    render(<GamePage />);
    await waitFor(() => expect(startCalls).toBe(1));

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("This game no longer exists.")).toBeInTheDocument();
    expect(screen.queryByText("Game not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Player not found")).not.toBeInTheDocument();
    const newGameButtons = screen.getAllByRole("button", { name: "New Game" });
    expect(newGameButtons).toHaveLength(1);
    const newGame = newGameButtons[0];
    expect(newGame).toBeEnabled();
    await user.click(newGame);
    await waitFor(() => expect(startCalls).toBe(2));
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
    expect(screen.getByText(/Find the Player/)).toBeInTheDocument();
  });

  it('AC-11: 404 Player not found shows exact message, input enabled, selected player kept context, no appended error', async () => {
    const user = userEvent.setup();
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => jsonResponse({ ok: false, status: 404, body: { error: "Player not found" } }),
    });

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("We couldn't find that player.")).toBeInTheDocument();
    expect(screen.queryByText("Game not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Player not found")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
    expect(screen.getByText(/Find the Player/)).toBeInTheDocument();
  });

  it("AC-12: 404 with unrecognized error shows generic message, keeps input enabled, never shows game-not-found text", async () => {
    const user = userEvent.setup();
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => jsonResponse({ ok: false, status: 404, body: { error: "Not Found" } }),
    });

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText("Game not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Player not found")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(screen.queryByText("This game no longer exists.")).not.toBeInTheDocument();
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
  });

  it("AC-14: 400 validation shows Invalid request, input enabled, no appended error", async () => {
    const user = userEvent.setup();
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () =>
        jsonResponse({
          ok: false,
          status: 400,
          body: { error: "Validation error", details: "bad" },
        }),
    });

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("Invalid request.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
  });

  it("AC-13: 500 shows generic message, re-enables input, keeps selected player, no auto-resend, preserves shown guesses", async () => {
    const user = userEvent.setup();
    let guessCalls = 0;
    installFetchMock({
      start: () => jsonResponse({ ok: true, status: 200, body: { id: 42 } }),
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => {
        guessCalls += 1;
        if (guessCalls === 1) {
          return jsonResponse({
            ok: true,
            status: 200,
            body: {
              id: 1,
              gameId: 42,
              attemptNumber: 1,
              team: "KC",
              position: "QB",
              jersey: 15,
              conference: "AFC",
              division: "West",
              result: {
                team: "incorrect",
                position: "correct",
                jersey: "higher",
                conference: "correct",
                division: "incorrect",
              },
              player: "Tom Brady",
              isWinner: false,
              isFinished: false,
            },
          });
        }
        return jsonResponse({ ok: false, status: 500, body: { error: "Internal Server Error" } });
      },
    });
    render(<GamePage />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());

    await submitGuessBySearchSelection(user);
    expect(await screen.findByText("Tom Brady")).toBeInTheDocument();

    await submitGuessBySearchSelection(user);
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(screen.getByText("Tom Brady")).toBeInTheDocument();
    await waitFor(() => {}, { timeout: 50 }).catch(() => undefined);
    expect(guessCalls).toBe(2);
  });

  it("AC-13: network failure on guess shows generic message, re-enables input, no auto-resend", async () => {
    const user = userEvent.setup();
    let guessCalls = 0;
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => {
        guessCalls += 1;
        return "reject";
      },
    });

    await submitGuessBySearchSelection(user);
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(guessCalls).toBe(1);
  });

  it('AC-15: legacy 200 + {"error":"Game not found"} treated as error (AC-10 behavior), no append, no blank page', async () => {
    const user = userEvent.setup();
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => jsonResponse({ ok: true, status: 200, body: { error: "Game not found" } }),
    });

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("This game no longer exists.")).toBeInTheDocument();
    expect(screen.queryByText("Game not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Player not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeInTheDocument();
  });

  it('AC-15: legacy 200 + {"error":"Player not found"} treated as error (AC-11 behavior), no append, no blank page', async () => {
    const user = userEvent.setup();
    await renderStartedGame({
      search: () => jsonResponse({ ok: true, status: 200, body: [mahomesResult] }),
      guess: () => jsonResponse({ ok: true, status: 200, body: { error: "Player not found" } }),
    });

    await submitGuessBySearchSelection(user);

    expect(await screen.findByText("We couldn't find that player.")).toBeInTheDocument();
    expect(screen.queryByText("Game not found")).not.toBeInTheDocument();
    expect(screen.queryByText("Player not found")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search a player...")).toBeEnabled();
    expect(screen.queryByText("Patrick Mahomes")).not.toBeInTheDocument();
  });
});

describe("GamePage start failure (A-06)", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_API_URL = "http://test";
  });

  it("AC-17: start failure shows generic message and Retry button, no auto-retry", async () => {
    let startCalls = 0;
    installFetchMock({
      start: () => {
        startCalls += 1;
        return jsonResponse({ ok: false, status: 500, body: { error: "Internal Server Error" } });
      },
    });
    render(<GamePage />);

    expect(await screen.findByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    await waitFor(() => {}, { timeout: 50 }).catch(() => undefined);
    expect(startCalls).toBe(1);
  });

  it("AC-17: activating Retry calls start again", async () => {
    const user = userEvent.setup();
    let startCalls = 0;
    installFetchMock({
      start: () => {
        startCalls += 1;
        if (startCalls === 1) {
          return jsonResponse({ ok: false, status: 500, body: { error: "Internal Server Error" } });
        }
        return jsonResponse({ ok: true, status: 200, body: { id: 7 } });
      },
    });
    render(<GamePage />);

    const retry = await screen.findByRole("button", { name: "Retry" });
    await user.click(retry);

    await waitFor(() => expect(startCalls).toBe(2));
  });
});
