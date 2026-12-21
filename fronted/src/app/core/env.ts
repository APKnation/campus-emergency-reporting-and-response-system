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

export const GRAPHQL_URL = `${API_URL}/graphql`;
export const REALTIME_URL = `${API_URL}/realtime`;

