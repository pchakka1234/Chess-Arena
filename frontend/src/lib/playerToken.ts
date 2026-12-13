const STORAGE_KEY = 'chess-arena.player-token';

/**
 * Each browser gets a long random token that identifies it as a player. The server stores only a hash of it on the
 * seats this browser occupies. It is never put in URLs.
 */
export function getPlayerToken(): string {
  let token = localStorage.getItem(STORAGE_KEY);
  if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(STORAGE_KEY, token);
  }
  return token;
}
