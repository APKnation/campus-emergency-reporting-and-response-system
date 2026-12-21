const toInt = (value: string | undefined, fallback: number): number => {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

export default () => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const production = nodeEnv === 'production';
  return {
    nodeEnv,
    production,
    port: toInt(process.env.PORT, 3000),
    corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:4200')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    database: {
      url:
        process.env.DATABASE_URL ??
        'postgres://postgres:postgres@localhost:5432/campus',
      // Schema sync is convenient in development. Use migrations in production.
      synchronize: (process.env.DB_SYNC ?? (production ? 'false' : 'true')) === 'true',
    },
    redis: { url: process.env.REDIS_URL ?? 'redis://localhost:6379' },
    jwt: {
      secret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me-dev-only-secret',
      expiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
    },
    upload: {
      dir: process.env.UPLOAD_DIR ?? 'uploads',
      maxBytes: toInt(process.env.MAX_UPLOAD_MB, 25) * 1024 * 1024,
    },
    campus: {
      name: process.env.CAMPUS_NAME ?? 'University Campus',
      lat: Number(process.env.CAMPUS_CENTER_LAT ?? -1.2921),
      lng: Number(process.env.CAMPUS_CENTER_LNG ?? 36.8219),
      zoom: toInt(process.env.CAMPUS_MAP_ZOOM, 16),
    },
    seedAdmin: {
      email: process.env.ADMIN_EMAIL ?? (production ? '' : 'admin@campus.local'),
      password: process.env.ADMIN_PASSWORD ?? (production ? '' : 'ChangeMe123'),
    },
  };
};

/** Fail fast on unsafe production configuration. */
export function validateEnv(env: Record<string, unknown>): Record<string, unknown> {
  if (env.NODE_ENV === 'production') {
    const secret = String(env.JWT_SECRET ?? '');
    if (secret.length < 32) {
      throw new Error('JWT_SECRET must be set to at least 32 characters in production');
    }
  }
  return env;
}
