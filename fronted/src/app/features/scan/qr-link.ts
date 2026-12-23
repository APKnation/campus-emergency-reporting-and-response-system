export type QrTarget = { kind: 'location'; id: string } | { kind: 'contacts' };

/**
 * Reads a scanned code. Only our own two pages are recognised, and only the path and id are used,
 * so a code can never send the user to another website.
 */
export function parseQr(text: string): QrTarget | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.pathname === '/emergency-contacts') return { kind: 'contacts' };
  const id = url.searchParams.get('loc') ?? '';
  return url.pathname === '/report/new' && /^[0-9a-f-]{36}$/i.test(id) ? { kind: 'location', id } : null;
}
