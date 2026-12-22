import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CurrentUser, type AuthUser } from '../common/auth.decorators.js';
import { LIMITS } from '../common/limits.js';
import { EmergenciesService } from './emergencies.service.js';
import { contentMatchesMime, isInline } from './evidence.util.js';

type UploadedEvidence = { originalname: string; filename: string; mimetype: string; size: number; path: string };

/** REST endpoints for evidence files, which do not fit well in GraphQL. */
@Controller('api')
export class EvidenceController {
  private readonly uploadDir: string;

  constructor(
    private readonly emergencies: EmergenciesService,
    config: ConfigService,
  ) {
    this.uploadDir = resolve(config.getOrThrow<string>('upload.dir'));
  }

  @Post('emergencies/:id/evidence')
  @Throttle({ default: { limit: LIMITS.uploadsPerMinute, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedEvidence | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('No file received');
    try {
      // The declared type was whitelisted by multer; verify the bytes agree.
      if (!(await contentMatchesMime(file.path, file.mimetype))) {
        throw new BadRequestException('The file content does not match its type');
      }
      const saved = await this.emergencies.addEvidence(user, id, file);
      return { id: saved.id, originalName: saved.originalName, mimeType: saved.mimeType, size: saved.size };
    } catch (err) {
      await rm(file.path, { force: true });
      throw err;
    }
  }

  @Get('evidence/:id')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const evidence = await this.emergencies.getEvidenceForDownload(user, id);
    const disposition = isInline(evidence.mimeType) ? 'inline' : 'attachment';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Type', evidence.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename*=UTF-8''${encodeURIComponent(evidence.originalName)}`,
    );
    res.sendFile(join(evidence.storedName), { root: this.uploadDir });
  }
}
