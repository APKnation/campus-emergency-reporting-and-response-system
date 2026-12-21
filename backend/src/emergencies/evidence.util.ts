import { open } from 'node:fs/promises';

/** Media types accepted as evidence. */
export const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
]);

const startsWith = (buf: Buffer, bytes: number[], offset = 0): boolean =>
  bytes.every((b, i) => buf[offset + i] === b);

/** Identify a file by its magic bytes. Returns null when unrecognised. */
export function sniffMime(buf: Buffer): string | null {
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buf, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf';
  if (startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm';
  if (startsWith(buf, [0x66, 0x74, 0x79, 0x70], 4)) {
    // ISO base media: "ftyp" brand decides between MP4 and QuickTime.
    return buf.subarray(8, 12).toString('ascii') === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  return null;
}

/** True when the file's real content matches its declared, allowed type. */
export async function contentMatchesMime(path: string, declared: string): Promise<boolean> {
  const handle = await open(path, 'r');
  try {
    const buf = Buffer.alloc(16);
    await handle.read(buf, 0, 16, 0);
    const actual = sniffMime(buf);
    if (!actual) return false;
    // Browsers sometimes label MOV/MP4 interchangeably.
    const family = (m: string) => (m.startsWith('video/mp4') || m === 'video/quicktime' ? 'mp4' : m);
    return family(actual) === family(declared);
  } finally {
    await handle.close();
  }
}

export const isInline = (mime: string): boolean => mime.startsWith('image/') || mime.startsWith('video/');
