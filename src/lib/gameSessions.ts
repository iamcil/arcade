import type { GameId } from '../types/game';

const SESSION_PREFIX = 'arcade_session_v1_';

export function saveGameSession<T>(gameId: GameId, data: T): void {
  try {
    localStorage.setItem(`${SESSION_PREFIX}${gameId}`, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadGameSession<T>(gameId: GameId): T | null {
  try {
    const raw = localStorage.getItem(`${SESSION_PREFIX}${gameId}`);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
