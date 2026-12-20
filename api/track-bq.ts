// POST /api/track-bq — fire-and-forget mirror of Plan Match (Supplement)
// tracking events into BigQuery (fourth-groove-488719-i8 ·
// plan_match_tracking.gh_analytics_events).
//
// Tracking is moving to BigQuery alongside Supabase. The browser keeps writing
// gh_analytics_events to Supabase byte-identically; it ALSO fire-and-forgets
// the same event body here. This route is the only BigQuery writer — the
// shopper's flow never depends on it.
//
// Rails:
//   * Additive. Supabase stays the source of truth; this never blocks the UI
//     and always answers fast.
//   * No service-account key and no new dependency: on Cloud Run we mint an
//     access token from the instance metadata server (the supplement runtime
//     SA, which has dataset-scoped WRITER on plan_match_tracking) and call the
//     BigQuery REST tabledata.insertAll endpoint. Off Cloud Run there is no
//     metadata server, so the insert simply no-ops.
//   * A BigQuery failure is logged and swallowed; the response is still 204.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomUUID } from 'node:crypto';

const BQ_PROJECT = process.env.BQ_PROJECT_ID || 'fourth-groove-488719-i8';
const BQ_DATASET = process.env.BQ_DATASET || 'plan_match_tracking';
const BQ_TABLE = process.env.BQ_TABLE || 'gh_analytics_events';
const MAX_BATCH = 50;
const INSERT_TIMEOUT_MS = 2500;

const CORE_TYPES = new Set([
  'pageview', 'pm_step', 'pm_impression', 'pm_opened',
  'pm_completed', 'pm_contacted', 'pm_enrolled',
  'bounce', 'session_end', 'web_contacted',
]);
function allowedEvent(t: unknown): t is string {
  return typeof t === 'string' && t.length > 0 && t.length <= 64 &&
    (CORE_TYPES.has(t) || t.startsWith('pm_') || t.startsWith('web_'));
}

const ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)?generationhealth\.me$/;

let tokenCache: { value: string; expiresAt: number } | null = null;
async function getAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt - 60_000 > now) return tokenCache.value;
  try {
    const r = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' } },
    );
    if (!r.ok) return null;
    const j = (await r.json()) as { access_token?: string; expires_in?: number };
    if (!j.access_token) return null;
    tokenCache = { value: j.access_token, expiresAt: now + (j.expires_in ?? 3600) * 1000 };
    return j.access_token;
  } catch {
    return null;
  }
}

function toInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}
function toStr(v: unknown, max = 4096): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v);
  return s.length > max ? s.slice(0, max) : s;
}

function toRow(b: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!b || typeof b !== 'object') return null;
  if (!allowedEvent(b.event_type)) return null;
  if (!b.session_id || typeof b.session_id !== 'string') return null;
  let meta: string | null = null;
  if (b.meta && typeof b.meta === 'object') {
    try { meta = JSON.stringify(b.meta); } catch { meta = null; }
  } else if (typeof b.meta === 'string' && b.meta) {
    meta = b.meta;
  }
  return {
    id: randomUUID(),
    created_at: new Date().toISOString(),
    session_id: toStr(b.session_id, 128),
    visitor_id: toStr(b.visitor_id, 128),
    event_type: b.event_type,
    page_url: toStr(b.page_url),
    page_slug: toStr(b.page_slug, 512),
    referrer: toStr(b.referrer),
    source: toStr(b.source, 64),
    referral_query: toStr(b.referral_query),
    session_duration_seconds: toInt(b.session_duration_seconds),
    pages_in_session: toInt(b.pages_in_session),
    county: toStr(b.county, 128),
    device_type: toStr(b.device_type, 32),
    plan_match_step: toStr(b.plan_match_step, 128),
    meta,
    dev_test: b.dev_test === true,
    user_agent: toStr(b.user_agent, 1024),
  };
}

async function insertRows(rows: Record<string, unknown>[]): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  const url = `https://bigquery.googleapis.com/bigquery/v2/projects/${BQ_PROJECT}/datasets/${BQ_DATASET}/tables/${BQ_TABLE}/insertAll`;
  const payload = { rows: rows.map((json) => ({ insertId: json.id as string, json })) };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), INSERT_TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      console.error('[track-bq] insertAll HTTP', r.status, (await r.text().catch(() => '')).slice(0, 500));
      return;
    }
    const j = (await r.json().catch(() => ({}))) as { insertErrors?: unknown };
    if (j.insertErrors) console.error('[track-bq] insertErrors', JSON.stringify(j.insertErrors).slice(0, 1000));
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && ORIGIN_RE.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).end(); return; }

  try {
    const body = req.body as unknown;
    const list = Array.isArray(body) ? body.slice(0, MAX_BATCH) : [body];
    const rows = list.map((b) => toRow(b as Record<string, unknown>)).filter(Boolean) as Record<string, unknown>[];
    if (rows.length > 0) await insertRows(rows);
  } catch (err) {
    console.error('[track-bq]', err instanceof Error ? err.message : String(err));
  }
  res.status(204).end();
}
