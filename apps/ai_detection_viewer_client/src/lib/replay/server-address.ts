/**
 * F14 follow-up (public deployment) — what the replay server's address says about it.
 *
 * The address is one WebSocket URL (`NEXT_PUBLIC_REPLAY_URL`, or a server on this machine by
 * default). Everything the screen derives from it lives here: where the scene list is, the short
 * name shown in the top bar, and whether a failed connection means "start the server yourself"
 * (a server on this machine) or "the public server is away or full".
 *
 * Pure string work, outside React and the store (Immutable Rule #3).
 */

/** The server's host as the browser would name it, lower-cased; '' when the address is not a URL. */
function hostnameOf(wsUrl: string): string {
  try {
    return new URL(wsUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * True when the address names this very machine (localhost, 127.0.0.1, ::1) — a server the user
 * starts themself. Anything else is a server somewhere else, which the user cannot start.
 * An address that is not a URL counts as local: the default is local, and so is the safe wording
 * ("start the server"), which is true for whoever mistyped it.
 */
export function isLocalServer(wsUrl: string): boolean {
  const host = hostnameOf(wsUrl);
  return host === '' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}

/** `GET` this for the list of recordings: same host, http(s) for ws(s), `/api/scenes` for `/replay`. */
export function sceneListUrl(wsUrl: string): string {
  return wsUrl.replace(/^ws/, 'http').replace(/\/replay\/?$/, '/api/scenes');
}

/** The short name of the server for the top bar: host and port, without scheme and path. */
export function serverLabel(wsUrl: string): string {
  return wsUrl.replace(/^wss?:\/\//, '').replace(/\/replay\/?$/, '');
}

/**
 * Why no connection has been made yet, as far as the browser can tell. A WebSocket that fails
 * says nothing about why, so the scene list (plain HTTP on the same server) is asked as well:
 *  - `local`: the address is this machine — the server is simply not running here.
 *  - `refused`: the public server answers HTTP but did not take the connection — it is full
 *    (its limit of connections at once).
 *  - `no-answer`: the public server does not answer at all (off, being replaced, or unreachable),
 *    or it has not been asked yet.
 */
export type Unreachable = 'local' | 'refused' | 'no-answer';

/** @param answersHttp did the scene list answer? `null`: not known yet. */
export function whyUnreachable(wsUrl: string, answersHttp: boolean | null): Unreachable {
  if (isLocalServer(wsUrl)) return 'local';
  return answersHttp === true ? 'refused' : 'no-answer';
}
