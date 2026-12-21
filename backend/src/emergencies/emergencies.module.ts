import { BadRequestException, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { diskStorage } from 'multer';
import { AuditModule } from '../audit/audit.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { TeamsModule } from '../teams/teams.js';
import { UsersModule } from '../users/users.module.js';
import { EmergenciesResolver } from './emergencies.resolver.js';
import { EmergenciesService } from './emergencies.service.js';
import { Emergency, EmergencyAssignment, Evidence, IncidentMessage, StatusChange } from './emergency.entities.js';
import { EvidenceController } from './evidence.controller.js';
import { ALLOWED_MIME_TYPES } from './evidence.util.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Emergency, EmergencyAssignment, IncidentMessage, StatusChange, Evidence]),
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dir = resolve(config.getOrThrow<string>('upload.dir'));
        mkdirSync(dir, { recursive: true });
        return {
          // Files are stored under random names, outside any public static path.
          storage: diskStorage({ destination: dir, filename: (_req, _file, cb) => cb(null, randomUUID()) }),
          limits: { fileSize: config.getOrThrow<number>('upload.maxBytes'), files: 1 },
          fileFilter: (_req: unknown, file: { mimetype: string }, cb: (e: Error | null, ok: boolean) => void) =>
            ALLOWED_MIME_TYPES.has(file.mimetype)
              ? cb(null, true)
              : cb(new BadRequestException('Only photos, videos and PDF files can be attached'), false),
        };
      },
    }),
    CatalogModule,
    UsersModule,
    TeamsModule,
    NotificationsModule,
    AuditModule,
  ],
  providers: [EmergenciesService, EmergenciesResolver],
  controllers: [EvidenceController],
  exports: [EmergenciesService, TypeOrmModule],
})
export class EmergenciesModule {}
