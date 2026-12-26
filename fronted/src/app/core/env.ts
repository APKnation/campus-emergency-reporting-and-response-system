/**
 * Backend origin. Override at deploy time without rebuilding by setting
 * `window.__API_URL__` in index.html. Defaults to the same host on port 3000.
 */
declare global {
  interface Window {
    __API_URL__?: string;
  }
}

export const API_URL: string =
  (typeof window !== 'undefined' && window.__API_URL__) ||
  (typeof location !== 'undefined' ? `${location.protocol}//${location.hostname}:3000` : 'http://localhost:3000');

/**
 * Signed out after this long without activity. People on duty get longer so they keep receiving live alerts.
 * Keep in step with SESSION_IDLE_MINUTES and SESSION_IDLE_MINUTES_RESPONDER on the server.
 */
export const idleLimitMs = (role: string | null): number =>
  (role === 'SECURITY_OFFICER' || role === 'EMERGENCY_COORDINATOR' ? 60 : 10) * 60_000;

export const GRAPHQL_URL = `${API_URL}/graphql`;
export const REALTIME_URL = `${API_URL}/realtime`;

