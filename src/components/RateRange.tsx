// Rates page body: the applicant's educated price RANGE, not a carrier list.
// Shows only the lowest available Plan G premium by age (no carrier names, no
// per-carrier lines or table). Data: Medicare Plan Finder filings via
// /api/medsup-rates. Exact carrier and rate come from the broker's quote.

import { useEffect, useMemo, useState } from 'react';
import { fetchMedsupCarriers, stateLabel, type MedsupCarrier } from '../lib/medsupRates';
import {
  PROJECTION_AGES,
  avgIncreasePct,
  cheapestAt,
  lowestTotalBetween,
  type AgeBand,
  type Gender,
} from '../lib/projectionStats';

const fmt = (n: number | null | undefined): string =>
  n == null ? '—' : '$' + Math.round(n).toLocaleString();

const card: React.CSSProperties = { border: '1px solid #e1e7ef', borderRadius: 12, padding: '14px 16px' };
const cardLabel: React.CSSProperties = { fontSize: 12, color: '#6b7a90' };
const cardVal: React.CSSProperties = { fontSize: 26, fontWeight: 600 };

export function RateRange({
  state,
  initialGender,
  initialAge,
}: {
  state: string;
  initialGender: Gender;
  initialAge: number;
}) {
  const [carriers, setCarriers] = useState<MedsupCarrier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nearest = Math.max(0, PROJECTION_AGES.findIndex((a) => a >= initialAge));
  const [idx, setIdx] = useState(nearest);

  useEffect(() => {
    const controller = new AbortController();
    setCarriers(null);
    setError(null);
    fetchMedsupCarriers(state, controller.signal)
      .then(setCarriers)
      .catch((e) => {
        if (e instanceof Error && e.name === 'AbortError') return;
        setError('Rates are not available right now.');
      });
    return () => controller.abort();
  }, [state]);

  const age = PROJECTION_AGES[idx] as AgeBand;
  const target = Math.min(age + 20, 95) as AgeBand;
  const gender = initialGender;
  const list = carriers ?? [];

  const lowestNow = useMemo(() => cheapestAt(list, gender, age), [list, gender, age]);
  const lowestTarget = useMemo(() => cheapestAt(list, gender, target), [list, gender, target]);
  const total = useMemo(() => lowestTotalBetween(list, gender, age, target), [list, gender, age, target]);
  const incr = useMemo(() => avgIncreasePct(list, gender, age, target), [list, gender, age, target]);
  const series = useMemo(
    () => PROJECTION_AGES.map((a) => cheapestAt(list, gender, a)?.p ?? null),
    [list, gender],
  );

  if (error) return <div className="sub-text">{error} Call (828) 761-3326 for your range.</div>;
  if (carriers === null) return <div className="sub-text">Loading rate data…</div>;
  if (carriers.length === 0) {
    return (
      <div className="sub-text">
        Rate ranges for {stateLabel(state)} are not loaded yet. Continue and we'll send your quotes.
      </div>
    );
  }

  // chart geometry: plot x 50..530 (80 per 5 yrs), y 200 at floor .. 20 at ceil
  const vals = series.filter((v): v is number => v !== null);
  const floor = Math.floor(Math.min(...vals) / 50) * 50 - 50;
  const ceil = Math.ceil(Math.max(...vals) / 50) * 50 + 50;
  const y = (v: number) => 200 - ((v - floor) / (ceil - floor)) * 180;
  const pts = series
    .map((v, i) => (v === null ? null : { x: 50 + i * 80, y: y(v), i }))
    .filter((p): p is { x: number; y: number; i: number } => p !== null);
  const ticks = [0, 1, 2, 3, 4].map((k) => floor + ((ceil - floor) * k) / 4);

  return (
    <div>
      <div style={{ background: '#0d2f5e', borderRadius: 14, padding: '22px 24px', color: '#fff', margin: '20px 0 0' }}>
        <div style={{ fontSize: 13, opacity: 0.85 }}>Rates received from Medicare Plan Finder (Medicare.gov)</div>
        <div style={{ fontSize: 12, letterSpacing: '.1em', color: '#83f0f9', marginTop: 10, textTransform: 'uppercase' }}>
          Lowest available premium at age {age}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
          <span style={{ fontSize: 26, fontWeight: 600 }}>$</span>
          <span style={{ fontSize: 60, fontWeight: 600, lineHeight: 1 }}>{lowestNow ? Math.round(lowestNow.p) : '—'}</span>
          <span style={{ fontSize: 16, opacity: 0.8 }}>/mo</span>
        </div>
      </div>

      <div className="gh-ms" style={{ marginTop: 22 }}>
        <div className="ms-slider-wrap">
          <div className="ms-age-display">
            Your age: <strong>{age}</strong>
          </div>
          <input
            type="range"
            className="ms-slider"
            min={0}
            max={PROJECTION_AGES.length - 1}
            step={1}
            value={idx}
            onChange={(e) => setIdx(parseInt(e.target.value, 10))}
            style={{ ['--pct' as string]: `${(idx / (PROJECTION_AGES.length - 1)) * 100}%` } as React.CSSProperties}
          />
          <div className="ms-age-marks">
            {PROJECTION_AGES.map((a) => (
              <span key={a}>{a}</span>
            ))}
          </div>
        </div>
      </div>
      <p style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.5, color: '#4a5b73', textAlign: 'center' }}>
        All rates are sourced from Medicare Plan Finder (Medicare.gov) and may vary by ZIP code, age,
        tobacco use and underwriting.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12, marginTop: 22 }}>
        <div style={card}><div style={cardLabel}>Lowest at {age}</div><div style={cardVal}>{fmt(lowestNow?.p)}<span style={{ fontSize: 13, fontWeight: 400, color: '#6b7a90' }}>/mo</span></div></div>
        <div style={card}><div style={cardLabel}>Lowest at {target}</div><div style={cardVal}>{fmt(lowestTarget?.p)}<span style={{ fontSize: 13, fontWeight: 400, color: '#6b7a90' }}>/mo</span></div></div>
        <div style={card}><div style={cardLabel}>Lowest total, {age} to {target}</div><div style={cardVal}>{fmt(total?.t)}</div></div>
        <div style={card}><div style={cardLabel}>Average increase, {age} to {target}</div><div style={cardVal}>{incr === null ? '—' : `${incr}%`}</div></div>
      </div>

      <div style={{ marginTop: 22, border: '1px solid #e1e7ef', borderRadius: 12, padding: '16px 12px 8px' }}>
        <div style={{ fontSize: 13, fontWeight: 600, margin: '0 8px 6px' }}>Lowest available Plan G premium by age</div>
        <svg viewBox="0 0 580 250" width="100%" role="img" aria-label="Line chart of the lowest available Plan G premium by age">
          <g stroke="#e6ebf2">
            {ticks.map((t) => (<line key={t} x1="50" x2="540" y1={y(t)} y2={y(t)} />))}
          </g>
          <g fontSize="12" fill="#6b7a90" fontFamily="monospace">
            {ticks.map((t) => (<text key={t} x="6" y={y(t) + 4}>{fmt(t)}</text>))}
            {PROJECTION_AGES.map((a, i) => (<text key={a} x={44 + i * 80} y="222">{a}</text>))}
          </g>
          <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#0a8f7a" strokeWidth="3" />
          <g fill="#fff" stroke="#0a8f7a" strokeWidth="3">
            {pts.map((p) => (<circle key={p.i} cx={p.x} cy={p.y} r={p.i === idx ? 8 : 5} />))}
          </g>
        </svg>
      </div>

      <div style={{ marginTop: 18, background: '#f4f7fb', borderRadius: 12, padding: '18px 20px', textAlign: 'center' }}>
        <div style={{ fontWeight: 600, fontSize: 19 }}>Want your exact carrier and rate?</div>
        <div style={{ fontSize: 14, color: '#4a5b73', marginTop: 4 }}>
          Call (828) 761-3326 · Robert Simm, Licensed NC Broker
        </div>
      </div>
    </div>
  );
}
