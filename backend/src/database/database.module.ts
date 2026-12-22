import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LIMITS } from '../common/limits.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.getOrThrow<string>('database.url');
        // Hosted databases such as Neon require TLS. Local Postgres does not.
        const useSsl = process.env.DATABASE_SSL ? process.env.DATABASE_SSL === 'true' : /sslmode=require|\.neon\.tech/.test(url);
        return {
          type: 'postgres' as const,
          url,
          ssl: useSsl ? { rejectUnauthorized: true } : false,
          synchronize: config.getOrThrow<boolean>('database.synchronize'),
          autoLoadEntities: true,
          // Neon suspends idle databases: give the first connection time to wake it.
          retryAttempts: 8,
          retryDelay: 3000,
          extra: {
            max: 10,
            connectionTimeoutMillis: 15000,
            idleTimeoutMillis: 30000,
            // Stop runaway queries from tying up the database.
            statement_timeout: LIMITS.dbStatementTimeoutMs,
            query_timeout: LIMITS.dbStatementTimeoutMs + 2000,
          },
        };
      },
    }),
  ],
})
export class DatabaseModule {}
