import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../server.bundle.mjs';

/**
 * Reconstructs the original `/api/...` request URL when Vercel rewrites nested
 * routes (`/api/(.*)`) to `/api/index?__path=$1`, while preserving all other
 * query parameters and leaving already-intact URLs unchanged.
 */
export function restoreOriginalApiUrl(req: IncomingMessage): void {
  const rawUrl = req.url || '/';
  if (!rawUrl.includes('__path=') && !rawUrl.startsWith('/api/index')) {
    return;
  }

  const parsed = new URL(rawUrl, 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__path');
  if (rewrittenPath === null) {
    return;
  }

  parsed.searchParams.delete('__path');
  const query = parsed.searchParams.toString();

  if (parsed.pathname === '/api/index' || parsed.pathname === '/api/index/') {
    const cleanPath = rewrittenPath.replace(/^\/+/, '');
    req.url = `/api/${cleanPath}${query ? `?${query}` : ''}`;
  } else {
    req.url = `${parsed.pathname}${query ? `?${query}` : ''}`;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  restoreOriginalApiUrl(req);
  return app(req, res);
}
