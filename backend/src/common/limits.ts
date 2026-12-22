/** Central, env-tunable limits. Window lengths are in seconds. */
const int = (name: string, fallback: number): number => {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const LIMITS = {
  /** Whole-API flood guard per IP address (campus Wi-Fi shares IPs, so keep this generous). */
  ipPerMinute: int('RATE_IP_PER_MIN', 300),
  /** Per signed-in account, across all operations. */
  accountPerMinute: int('RATE_ACCOUNT_PER_MIN', 120),
  /** Simultaneous in-flight requests per account (or IP when anonymous). */
  concurrentPerUser: int('RATE_CONCURRENT', 10),

  loginPerMinuteIp: int('RATE_LOGIN_PER_MIN', 20),
  loginMaxFailures: int('LOGIN_MAX_FAILURES', 5),
  loginLockSeconds: int('LOGIN_LOCK_MINUTES', 15) * 60,
  registerPerMinute: int('RATE_REGISTER_PER_MIN', 5),
  resetRequestsPer5Min: int('RATE_RESET_PER_5MIN', 3),
  resetAttemptsPer5Min: int('RATE_RESET_TOKEN_PER_5MIN', 5),

  reportsPerHour: int('RATE_REPORTS_PER_HOUR', 20),
  messagesPerMinute: int('RATE_MESSAGES_PER_MIN', 20),
  broadcastsPerMinute: int('RATE_BROADCASTS_PER_MIN', 10),
  exportsPerHour: int('RATE_EXPORTS_PER_HOUR', 5),
  uploadsPerMinute: int('RATE_UPLOADS_PER_MIN', 10),
  searchesPerMinute: int('RATE_SEARCH_PER_MIN', 30),

  bodyLimit: process.env.BODY_LIMIT ?? '1mb',
  requestTimeoutMs: int('REQUEST_TIMEOUT_MS', 30_000),
  dbStatementTimeoutMs: int('DB_STATEMENT_TIMEOUT_MS', 10_000),
} as const;
