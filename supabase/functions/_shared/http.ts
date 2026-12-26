/**
 * HTTP helpers shared by the ReachFlow Edge Functions: CORS, JSON bodies and
 * error responses. Error responses never include provider details.
 */

import type { ApiError, ApiErrorCode } from './types.ts';

const DEFAULT_ORIGINS = [
  'https://rupantorsoft.com',
  'https://www.rupantorsoft.com',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

function allowedOrigins(): string[] {
  const configured = Deno.env.get('REACHFLOW_ALLOWED_ORIGINS');
  return configured ? configured.split(',').map((o) => o.trim()).filter(Boolean) : DEFAULT_ORIGINS;
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = allowedOrigins();
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const STATUS_FOR: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  bad_request: 400,
  not_found: 404,
  service_unavailable: 409,
  insufficient_funds: 402,
  price_changed: 409,
  quantity_out_of_range: 400,
  invalid_url: 400,
  invalid_drip_feed: 400,
  refill_not_supported: 409,
  refill_not_eligible: 409,
  fulfilment_failed: 502,
  method_not_allowed: 405,
  internal: 500,
};

export class HttpError extends Error {
  constructor(readonly code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorResponse(req: Request, code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return json(req, body, STATUS_FOR[code]);
}

export async function readJson<T>(req: Request): Promise<Partial<T>> {
  try {
    const body = await req.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error('not an object');
    return body as Partial<T>;
  } catch {
    throw new HttpError('bad_request', 'Request body must be a JSON object.');
  }
}

/**
 * Wraps a handler with CORS preflight, POST-only and error handling.
 * Unknown errors are logged server-side and returned as a generic message.
 */
export function handler(name: string, fn: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
    if (req.method !== 'POST') return errorResponse(req, 'method_not_allowed', 'Use POST.');
    try {
      return await fn(req);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(req, error.code, error.message);
      if (error instanceof Error && error.name === 'ValidationError') {
        const code = (error as Error & { code: ApiErrorCode }).code;
        return errorResponse(req, code, error.message);
      }
      console.error(`[${name}] unhandled error`, error);
      return errorResponse(req, 'internal', 'Something went wrong. Please try again.');
    }
  };
}
