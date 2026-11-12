"use client"

import { useCallback, useEffect, useState } from "react";
import PlayerInput from "../components/PlayerInput";
import GuessRow from "../components/GuessRow";

const MSG_GAME_NOT_FOUND = "This game no longer exists.";
const MSG_PLAYER_NOT_FOUND = "We couldn't find that player.";
const MSG_GENERIC = "Something went wrong. Please try again.";
const MSG_BAD_REQUEST = "Invalid request.";

type GuessEntry = Record<string, unknown>;

type ApiError = { error?: unknown };

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function getErrorString(body: unknown): string | null {
    if (body && typeof body === "object" && "error" in body) {
        const value = (body as ApiError).error;
        return typeof value === "string" ? value : String(value);
    }
    return null;
}

export default function GamePage(){

    const [gameId, setGameId] = useState<number | null>(null)
    const [guesses, setGuesses] = useState<GuessEntry[]> ([])
    const [guessError, setGuessError] = useState<string | null>(null)
    const [startError, setStartError] = useState<string | null>(null)
    const [gameMissing, setGameMissing] = useState(false)

     const startGame = useCallback(async (options?: { reset?: boolean }) => {
    if (options?.reset) {
      setStartError(null);
      setGameMissing(false);
      setGuessError(null);
      setGameId(null);
      setGuesses([]);
    }
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/game/start`, {
        method: "POST",
      });
      const data = await readJson(res);
      const error = getErrorString(data);
      if (!res.ok || error) {
        setStartError(MSG_GENERIC);
        return;
      }
      if (data && typeof data === "object" && "id" in data) {
        setGameId((data as { id: number }).id);
      } else {
        setStartError(MSG_GENERIC);
      }
    } catch {
      setStartError(MSG_GENERIC);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const id = setTimeout(() => {
      if (!active) return;
      void startGame();
    }, 0);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [startGame]);

    const handleGuess = async ( playerId: number ) =>{
        if(!gameId || gameMissing) return
        setGuessError(null);
        try {
            const res = await  fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/game/${gameId}/guess`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ playerId })
            });
            const data = await readJson(res);
            const error = getErrorString(data);
            if (!res.ok || error) {
                if (error === "Game not found") {
                    setGuessError(MSG_GAME_NOT_FOUND);
                    setGameMissing(true);
                    return;
                }
                if (error === "Player not found") {
                    setGuessError(MSG_PLAYER_NOT_FOUND);
                    return;
                }
                if (res.status === 404) {
                    setGuessError(MSG_GENERIC);
                    return;
                }
                if (res.status === 400) {
                    setGuessError(MSG_BAD_REQUEST);
                    return;
                }
                setGuessError(MSG_GENERIC);
                return;
            }
            if (data && typeof data === "object") {
                setGuesses(prev => [...prev, data as GuessEntry]);
            }
        } catch {
            setGuessError(MSG_GENERIC);
        }
    }
    const isGameWon = guesses.some(g => g.isWinner === true);
    const isFinished = [...guesses].reverse().find(g => g.isFinished === true);
    return (
        <div className="min-h-screen bg-gray-200 flex flex-col items-center p-6">
            <h1 className="text-3xl font-bold mb-6">Find the Player 🏈</h1>
            <div className="w-full max-w-4xl bg-white p-6 rounded-2xl shadow">
                {startError ? (
                    <div className="mb-4">
                        <p className="text-red-600 text-sm mb-2">{startError}</p>
                        <button
                            type="button"
                            onClick={() => void startGame({ reset: true })}
                            className="p-2 bg-gray-800 text-white rounded-lg hover:bg-gray-600"
                        >
                            Retry
                        </button>
                    </div>
                ) : null}
                <PlayerInput onGuess={handleGuess} disabled={Boolean(isFinished) || gameMissing}/>
                {guessError ? (
                    <div className="mt-2 text-sm text-red-600">
                        <p>{guessError}</p>
                    </div>
                ) : null}
                <div className="grid grid-cols-6 gap-2 mt-6 text-sm font-bold text-gray-600 mb-10">
                    <div className="text-center">Player</div>
                    <div className="text-center">Team</div>
                    <div className="text-center">Position</div>
                    <div className="text-center">Jersey</div>
                    <div className="text-center">Conference</div>
                    <div className="text-center">Division</div>
                </div>
                {guesses.map((g, i) => (
                    <GuessRow key={i} guess={g}/>
                ))}

                {isGameWon &&(
                    <div className="mt-4 p-4 bg-green-100 text-green-800 rounded text-center font-semibold">
                        🎉 Correct! You found the player!
                    </div>
                )}
                
                {isFinished && !isGameWon &&(
                    <div className="mt-4 p-4 bg-red-100 text-red-800 rounded text-center font-semibold">
                        You Lost! <br/>
                        <span className="text-sm text-opacity-70">Correct: {String(isFinished.secretPlayer ?? "")}</span>
                    </div>
                )}
                <div className="text-sm text-gray-500 mt-4 text-center" >
                    Attempts: {guesses.length} / 6
                </div>
                
            </div>
            <button onClick={() => void startGame({ reset: true })} disabled={startError !== null}
                  className="mt-7 p-3 bg-gray-800 text-white rounded-2xl place-self-center hover:bg-gray-500 disabled:opacity-50 ">New Game</button>
        </div>

    )
}
