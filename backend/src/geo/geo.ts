import { Injectable, Logger, Module } from '@nestjs/common';
import geoip from 'geoip-lite';

export interface ClientContext {
  ip: string | null;
  userAgent: string | null;
  /** Human-readable approximate place, e.g. "Nairobi, Kenya" or "Local network". */
  location: string | null;
  latitude: number | null;
  longitude: number | null;
}

const COUNTRIES = new Intl.DisplayNames(['en'], { type: 'region' });

const stripMappedPrefix = (ip: string) => ip.replace(/^::ffff:/i, '');

export function isPrivateIp(ip: string): boolean {
  return (
    ip === '::1' ||
    /^127\./.test(ip) ||
    /^10\./.test(ip) ||
    /^192\.168\./.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^169\.254\./.test(ip) ||
    /^f[cd][0-9a-f]{2}:/i.test(ip) ||
    /^fe80:/i.test(ip)
  );
}

/** Reads the caller's IP from the request. Behind a proxy, set TRUST_PROXY so req.ip is the real client. */
export function requestIp(req: any): string | null {
  const raw: unknown = req?.ip ?? req?.socket?.remoteAddress;
  return typeof raw === 'string' && raw ? stripMappedPrefix(raw) : null;
}

@Injectable()
export class GeoService {
  private readonly logger = new Logger(GeoService.name);

  /** Approximate location from the IP address, resolved offline (no data leaves the server). */
  locate(ip: string | null): Pick<ClientContext, 'location' | 'latitude' | 'longitude'> {
    const none = { location: null, latitude: null, longitude: null };
    if (!ip) return none;
    if (isPrivateIp(ip)) return { location: 'Local network', latitude: null, longitude: null };
    try {
      const hit = geoip.lookup(ip);
      if (!hit) return { location: 'Unknown location', latitude: null, longitude: null };
      const country = hit.country ? (COUNTRIES.of(hit.country) ?? hit.country) : '';
      const label = [hit.city, country].filter(Boolean).join(', ');
      return { location: label || 'Unknown location', latitude: hit.ll?.[0] ?? null, longitude: hit.ll?.[1] ?? null };
    } catch (err) {
      this.logger.warn(`geo lookup failed: ${(err as Error).message}`);
      return none;
    }
  }

  fromRequest(req: any): ClientContext {
    const ip = requestIp(req);
    return {
      ip,
      userAgent: String(req?.headers?.['user-agent'] ?? '').slice(0, 300) || null,
      ...this.locate(ip),
    };
  }
}

@Module({ providers: [GeoService], exports: [GeoService] })
export class GeoModule {}
