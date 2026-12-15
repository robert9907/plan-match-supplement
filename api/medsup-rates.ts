// GET /api/medsup-rates — LOCKED.
//
// Plan G age-banded rates are no longer served to the public. The projection
// chart now loads them from Plan Match's cookie-gated endpoint
// (/api/broker-unlock/supp-rates on planmatch.generationhealth.me) after the
// broker's fingerprint star. This route stays only so old clients and the
// server's route table get a clean answer instead of a 404; it reads no data.

import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(401).json({ ok: false, error: 'locked' });
}
