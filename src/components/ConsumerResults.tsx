// Shopper-facing results: a qualification summary and an educated price range,
// then a request-quotes form. No carrier names or per-carrier prices are shown;
// the broker prepares quotes and sends them himself. Acceptance is not
// guaranteed: final rates come from the carrier's underwriting department.

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFlow } from '../context/FlowContext';
import { scoreApplication, type ScoringResult } from '../lib/scoringEngine';
import { prefetchRates } from '../lib/cmsPremiums';
import { submitQuoteRequest } from '../lib/submitQuoteRequest';
import {
  TCPA_CONSENT_DISCLOSURE_PREFIX,
  TCPA_CONSENT_DISCLOSURE_SUFFIX,
  TCPA_CONSENT_PREAMBLE,
  TCPA_CONSENT_SELLER,
} from '../lib/tcpa-consent';
import { BackRow, Frame } from './Frame';
import { MedigapDisclosures } from './MedigapDisclosures';
import { RateSourceDisclosure } from './RateSourceDisclosure';

const $ = (n: number) => '$' + Math.round(n).toLocaleString();

export function ConsumerResults() {
  const navigate = useNavigate();
  const flow = useFlow();
  const app = flow.application;
  const [scoring, setScoring] = useState<ScoringResult | null>(flow.scoring && flow.scoring.isOep === flow.isOep ? flow.scoring : null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    // The Health screen caches an underwritten score; an OEP shopper still
    // needs the guaranteed-acceptance result, so only reuse a matching one.
    if (flow.scoring && flow.scoring.isOep === flow.isOep) {
      setScoring(flow.scoring);
      return;
    }
    if (!flow.gender || !flow.tobacco) return;
    let cancelled = false;
    (async () => {
      try {
        await prefetchRates(flow.zip, flow.gender === 'Female' ? 'FEMALE' : 'MALE');
        if (cancelled) return;
        const result = scoreApplication({
          age: flow.age,
          gender: flow.gender!,
          tobacco: flow.tobacco!,
          zip: flow.zip,
          meds: flow.meds,
          health: flow.health,
          heightIn: flow.heightIn,
          weightLbs: flow.weightLbs,
          oep: flow.isOep,
        });
        flow.setScoring(result);
        setScoring(result);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Could not load rates');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.scoring]);

  // Educated range, unnamed: lowest Plan G low end to the high end of the five
  // cheapest options. Never tied to a carrier.
  const range = useMemo(() => {
    if (!scoring) return { lo: null as number | null, hi: null as number | null };
    const priced = scoring.carriers.filter((c) => c.planGLo > 0).sort((a, b) => a.planGLo - b.planGLo);
    if (priced.length === 0) return { lo: null, hi: null };
    const top = priced.slice(0, 5);
    return { lo: priced[0].planGLo, hi: Math.max(...top.map((c) => c.planGHi)) };
  }, [scoring]);

  if (!scoring) {
    const stale = !flow.gender || !flow.tobacco;
    return (
      <Frame step={5}>
        <BackRow onClick={() => navigate('/')} />
        <h1 className="headline">
          {stale ? "Let's start from the beginning." : loadError ? "Couldn't load your range." : 'Loading your results…'}
        </h1>
        {(stale || loadError) && (
          <button className="btn" onClick={() => navigate('/')} type="button">
            Start over →
          </button>
        )}
      </Frame>
    );
  }

  const factors: Array<[string, number]> = [
    ['Medications', scoring.factorMeds],
    ['Health history', scoring.factorHealth],
    ['Build', scoring.factorBuild],
    ['Tobacco', scoring.factorTobacco],
  ];
  const phoneDigits = app.phone.replace(/\D/g, '');
  const ready =
    app.firstName.trim() && app.lastName.trim() && phoneDigits.length >= 10 &&
    /.+@.+\..+/.test(app.email) && app.authChecks[4];

  const submit = async () => {
    setBusy(true);
    setErrors([]);
    try {
      const r = await submitQuoteRequest(flow, flow.age, range);
      if (r.ok) {
        flow.markQuoteRequested();
        navigate('/submitted');
      } else {
        setErrors((r.errors ?? []).map((e) => e.message));
      }
    } catch {
      setErrors(['Could not send your request. Please call (828) 761-3326.']);
    } finally {
      setBusy(false);
    }
  };

  const field: React.CSSProperties = {
    width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #cfd8e3',
    fontSize: 16, marginBottom: 10, boxSizing: 'border-box',
  };

  return (
    <Frame step={5}>
      <BackRow onClick={() => navigate('/health')} />
      <div className="step-label">Step 5 of 5 · Your results</div>
      <h1 className="headline">
        Here's where you <em>stand.</em>
      </h1>
      <div className="sub-text">
        {flow.age} · {flow.gender ?? '—'} · ZIP {flow.zip}
      </div>

      <div style={{ background: '#0d2f5e', color: '#fff', borderRadius: 14, padding: '20px 22px', margin: '16px 0' }}>
        <div style={{ fontSize: 12, letterSpacing: '.1em', color: '#83f0f9', textTransform: 'uppercase' }}>
          Your estimated Plan G range
        </div>
        <div style={{ fontSize: 40, fontWeight: 600, marginTop: 4 }}>
          {range.lo !== null && range.hi !== null ? `${$(range.lo)} – ${$(range.hi)}` : 'Call for your range'}
          {range.lo !== null && <span style={{ fontSize: 16, opacity: 0.8 }}> /mo</span>}
        </div>
        <div style={{ fontSize: 13, opacity: 0.85, marginTop: 6 }}>{scoring.verdict}</div>
      </div>

      {!scoring.isOep && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10, marginBottom: 12 }}>
          {factors.map(([label, v]) => (
            <div key={label} style={{ border: '1px solid #e1e7ef', borderRadius: 12, padding: '12px 14px' }}>
              <div style={{ fontSize: 12, color: '#6b7a90' }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{v}%</div>
            </div>
          ))}
        </div>
      )}

      <div className="sub-text">
        Acceptance is not guaranteed. Final rates come from each carrier's underwriting department.
        Rates are estimates from Medicare Plan Finder filings, not a quote.
      </div>

      <div className="sec-label" style={{ marginTop: 22 }}>Get your personalized quotes</div>
      <div className="sub-text" style={{ marginBottom: 12 }}>
        Robert Simm, a licensed North Carolina broker, reviews your answers and sends your quotes.
      </div>
      <input style={field} placeholder="First name" autoComplete="given-name" value={app.firstName} onChange={(e) => flow.updateApplication({ firstName: e.target.value })} />
      <input style={field} placeholder="Last name" autoComplete="family-name" value={app.lastName} onChange={(e) => flow.updateApplication({ lastName: e.target.value })} />
      <input style={field} placeholder="Mobile phone" type="tel" autoComplete="tel" value={app.phone} onChange={(e) => flow.updateApplication({ phone: e.target.value })} />
      <input style={field} placeholder="Email" type="email" autoComplete="email" value={app.email} onChange={(e) => flow.updateApplication({ email: e.target.value })} />

      {/* TCPA consent, separately and conspicuously identified (47 CFR 64.1200(f)(9)). Index 4. */}
      <div style={{ marginTop: 10, padding: '14px 16px', background: 'rgba(13,47,94,0.04)', border: '1px solid rgba(13,47,94,0.12)', borderRadius: 10 }}>
        <div className="sec-label" style={{ margin: 0, color: '#0d2f5e', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
          TCPA Communication Consent
        </div>
        <div className="sub-text" style={{ marginTop: 4, marginBottom: 10 }}>{TCPA_CONSENT_PREAMBLE}</div>
        <div className="auth-check" onClick={() => flow.toggleAuthCheck(4)} style={{ marginTop: 0 }}>
          <div className={`auth-checkbox${app.authChecks[4] ? ' checked' : ''}`} />
          <div className="auth-text">
            {TCPA_CONSENT_DISCLOSURE_PREFIX}
            <strong>{TCPA_CONSENT_SELLER}</strong>
            {TCPA_CONSENT_DISCLOSURE_SUFFIX}
          </div>
        </div>
      </div>

      {errors.length > 0 && (
        <div style={{ color: '#b42318', fontSize: 14, margin: '10px 0' }}>{errors.join(' ')}</div>
      )}
      <button className="btn" type="button" disabled={!ready || busy} onClick={submit} style={{ marginTop: 14 }}>
        {busy ? 'Sending…' : 'Send my information →'}
      </button>

      <RateSourceDisclosure />

      <div className="disclaimer">
        <strong>About these results:</strong> Qualification scores and estimated premiums are based on publicly available
        underwriting guidelines, CMS Plan Finder data, and predicted rate class. They are not guarantees. Final acceptance
        and rates are determined by each carrier's underwriting department. Exact quote provided before enrollment.
        <br />
        <br />
        <strong>We do not offer every plan available in your area.</strong> See the{' '}
        <a
          href="https://www.medicare.gov/medigap-supplemental-insurance-plans/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Medicare Plan Finder
        </a>{' '}
        or call 1-800-MEDICARE for information on all of your options. This tool does not provide medical
        advice. Medicare Supplement plans do not cover prescription drugs. You'll need a separate standalone Part D
        prescription drug plan to cover your medications.
        <br />
        <br />
        <a
          className="cross-sell-cta"
          href="https://planmatch.generationhealth.me"
          target="_blank"
          rel="noopener noreferrer"
        >
          Compare Part D options →
        </a>
      </div>

      <MedigapDisclosures />
    </Frame>
  );
}
