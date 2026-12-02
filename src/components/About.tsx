import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFlow, type PromptReason } from '../context/FlowContext';
import { prefetchRates } from '../lib/cmsPremiums';
import { deriveLicensedStateOrUndefined } from '../lib/licensedStates';
import { BackRow, Frame } from './Frame';
import { MedigapExplainer } from './MedigapExplainer';
import { useExplainer } from './Explainer';

const PROMPTS: Exclude<PromptReason, null>[] = [
  'Turning 65',
  'Switching plans',
  'Leaving MA',
  'Rate increase',
  'Exploring',
];

const PROMPT_EXPLAINERS: Record<Exclude<PromptReason, null>, { icon: string; text: React.ReactNode }> = {
  'Turning 65': {
    icon: '✓',
    text: (
      <>
        <strong>Open Enrollment Period</strong> — 6-month window when you turn 65 with Part B. Every carrier must accept you
        at standard rates. No health questions.
      </>
    ),
  },
  'Switching plans': {
    icon: '⚠',
    text: (
      <>
        <strong>Medical underwriting applies.</strong> Carriers will review your health, medications, and weight before
        accepting you.
      </>
    ),
  },
  'Leaving MA': {
    icon: '⚠',
    text: (
      <>
        <strong>Trial right may apply.</strong> If you've been on MA less than 12 months, you may have guaranteed issue
        rights. Otherwise, underwriting applies.
      </>
    ),
  },
  'Rate increase': {
    icon: '⚠',
    text: (
      <>
        <strong>Shopping for a better rate.</strong> Switching carriers requires medical underwriting. Let's see who will
        accept you.
      </>
    ),
  },
  Exploring: {
    icon: 'ℹ',
    text: (
      <>
        <strong>No pressure.</strong> See what you qualify for and what it would cost. No application submitted without
        your say-so.
      </>
    ),
  },
};

const SHOW_MA_CROSSSELL: PromptReason[] = ['Exploring', 'Leaving MA', 'Switching plans'];

// Up-front health screen for anyone outside Open Enrollment. These are the
// conditions nearly every Medigap carrier in NC/TX/GA declines on, so a "yes"
// stops the flow before rates and an application instead of after.
const KNOCKOUTS: { key: string; text: string }[] = [
  {
    key: 'treatment',
    text: 'In the last 2 years, have you been treated for cancer (other than basal-cell skin cancer), or had a heart attack, stroke or heart surgery?',
  },
  {
    key: 'care',
    text: 'Do you use oxygen, need kidney dialysis, use a wheelchair, or live in a nursing home or get home health care?',
  },
  {
    key: 'diagnosis',
    text: 'Have you been diagnosed with Alzheimer’s or dementia, ALS, COPD or emphysema, or congestive heart failure?',
  },
];

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => String(i + 1));

// 1930 → 1970 newest first — Medicare Supplement is ~Medicare-age only.
const YEAR_OPTIONS: string[] = (() => {
  const out: string[] = [];
  for (let y = 1970; y >= 1930; y--) out.push(String(y));
  return out;
})();

export function About() {
  const navigate = useNavigate();
  const flow = useFlow();
  const promptHelp = useExplainer('supp.prompt');
  const [maDismissed, setMaDismissed] = useState(false);

  // Rob is licensed in NC/TX/GA only. api/rates.ts:stateForZip silently
  // defaults to NC for any unmapped prefix, which would otherwise surface
  // NC carrier rates to an OOS consumer and feed a misrated application.
  // Gate the Continue button here so the flow never starts for OOS ZIPs.
  const licensedZipState =
    flow.zip.length === 5 ? deriveLicensedStateOrUndefined(flow.zip) : undefined;
  const unlicensed = flow.zip.length === 5 && licensedZipState === undefined;

  const [knockouts, setKnockouts] = useState<Record<string, 'y' | 'n'>>({});
  const underwritten = flow.prompt !== null && flow.prompt !== 'Turning 65';
  const knockedOut = underwritten && KNOCKOUTS.some((k) => knockouts[k.key] === 'y');
  const knockoutsDone = !underwritten || KNOCKOUTS.every((k) => knockouts[k.key] !== undefined);

  const canContinue =
    flow.prompt !== null &&
    knockoutsDone &&
    !knockedOut &&
    flow.dob.month !== '' &&
    flow.dob.day !== '' &&
    flow.dob.year !== '' &&
    flow.gender !== null &&
    flow.tobacco !== null &&
    flow.zip.length === 5 &&
    !unlicensed;

  const ageMessage = useMemo(() => {
    if (flow.age <= 0) return null;
    if (flow.age < 60) {
      return { tone: 'warn' as const, text: `Age ${flow.age} — Medicare Supplement requires Medicare enrollment (usually 65+).` };
    }
    if (flow.age < 65) {
      return { tone: 'warn' as const, text: `Age ${flow.age} — some carriers require age 65+ for Supplement.` };
    }
    return { tone: 'ok' as const, text: `Age ${flow.age} — Medicare eligible` };
  }, [flow.age]);

  useEffect(() => {
    if (flow.prompt && !SHOW_MA_CROSSSELL.includes(flow.prompt)) setMaDismissed(false);
  }, [flow.prompt]);

  const onContinue = () => {
    if (!canContinue) return;
    // Fire-and-forget warm-up — by the time the user reaches Health/Results,
    // the rate bundle is usually already cached. Failures here are silent;
    // the awaited prefetch on those screens will surface any real error.
    if (flow.gender && flow.zip.length === 5) {
      void prefetchRates(flow.zip, flow.gender === 'Female' ? 'FEMALE' : 'MALE').catch(() => {});
    }
    // Everyone gets the rate projection next. OEP users still skip Meds +
    // Health from there — RateProjection.tsx handles the branch on continue.
    navigate('/rates');
  };

  return (
    <Frame step={1}>
      <BackRow onClick={() => navigate(-1)} />
      <div className="step-label">Step 1 of 5 · About you</div>
      <h1 className="headline">
        You deserve the right <em>coverage.</em>
      </h1>

      <MedigapExplainer />

      <div className="sec-label">
        What's prompting this? <span className="sec-hint">(tap one)</span>
        {promptHelp.pill}
      </div>
      {promptHelp.panel}
      <div className="chip-row">
        {PROMPTS.map((p) => (
          <button
            key={p}
            className={`chip${flow.prompt === p ? ' sel' : ''}`}
            onClick={() => flow.setPrompt(p)}
            type="button"
          >
            {p}
          </button>
        ))}
      </div>

      {flow.prompt && (
        <div className="green-explainer">
          <span className="ge-check">{PROMPT_EXPLAINERS[flow.prompt].icon}</span>
          <span className="ge-text">{PROMPT_EXPLAINERS[flow.prompt].text}</span>
        </div>
      )}

      {underwritten && (
        <div className="uw-screen" role="region" aria-label="Health questions">
          <div className="uw-title">Before we go further: health questions</div>
          <p className="uw-body">
            Outside your first 6 months on Part B, Medicare Supplement carriers can turn you down for health reasons.
            Three quick yes-or-no questions tell us whether applying makes sense.
            {flow.prompt === 'Leaving MA' &&
              ' If you joined Medicare Advantage for the first time less than 12 months ago, you may not need to answer these — call Rob.'}
          </p>
          {KNOCKOUTS.map((k, i) => (
            <div key={k.key} className="uw-q">
              <div className="uw-q-text">
                {i + 1}. {k.text}
              </div>
              <div className="chip-row">
                {(['n', 'y'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`chip uw-chip${knockouts[k.key] === v ? " sel" : ""}`}
                    aria-pressed={knockouts[k.key] === v}
                    onClick={() => setKnockouts((s) => ({ ...s, [k.key]: v }))}
                  >
                    {v === 'y' ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {knockedOut && (
            <div className="uw-stop" role="alert">
              <strong>A Medicare Supplement likely isn’t available to you right now.</strong> With a “yes” above, most
              carriers decline the application. A Medicare Advantage plan can’t turn you down for your health, and Rob
              can check whether any guaranteed-issue right applies to you.
              <div className="uw-stop-actions">
                <a className="cross-sell-cta" href="https://planmatch.generationhealth.me" target="_blank" rel="noreferrer">
                  See Medicare Advantage options →
                </a>
                <a className="cross-sell-cta" href="tel:+18287613326">
                  Call Rob · (828) 761-3326
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="info-callout">
        <span className="info-icon">ℹ</span>
        <span className="info-text">
          <strong>Why we ask</strong> · Your situation determines whether carriers can ask health questions. Turning 65 =
          guaranteed issue (no underwriting). Everyone else = medical underwriting applies.
        </span>
      </div>

      {flow.prompt && SHOW_MA_CROSSSELL.includes(flow.prompt) && !maDismissed && (
        <div className="cross-sell">
          <button
            className="cross-sell-close"
            onClick={() => setMaDismissed(true)}
            type="button"
            aria-label="Dismiss"
          >
            ×
          </button>
          <div className="cross-sell-title">Considering Medicare Advantage?</div>
          <div className="cross-sell-body">
            Medicare Advantage plans accept everyone regardless of health — no underwriting, no health questions. They also
            cover prescriptions, dental, vision, and hearing in one plan.
          </div>
          <a
            className="cross-sell-cta"
            href="https://planmatch.generationhealth.me"
            target="_blank"
            rel="noreferrer"
          >
            Explore Medicare Advantage options →
          </a>
        </div>
      )}

      <div className="sec-label">Date of birth</div>
      <div className="dob-row">
        <select
          value={flow.dob.month}
          onChange={(e) => flow.setDob({ ...flow.dob, month: e.target.value })}
          aria-label="Birth month"
        >
          <option value="">Month</option>
          {MONTH_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <select
          value={flow.dob.day}
          onChange={(e) => flow.setDob({ ...flow.dob, day: e.target.value })}
          aria-label="Birth day"
        >
          <option value="">Day</option>
          {DAY_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select
          value={flow.dob.year}
          onChange={(e) => flow.setDob({ ...flow.dob, year: e.target.value })}
          aria-label="Birth year"
        >
          <option value="">Year</option>
          {YEAR_OPTIONS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      {ageMessage && <div className={`age-callout ${ageMessage.tone}`}>{ageMessage.text}</div>}

      <div className="sec-label">Gender</div>
      <div className="chip-row">
        {(['Male', 'Female'] as const).map((g) => (
          <button
            key={g}
            className={`chip${flow.gender === g ? ' sel' : ''}`}
            onClick={() => flow.setGender(g)}
            type="button"
          >
            {g}
          </button>
        ))}
      </div>

      <div className="sec-label">Tobacco use in last 12 months?</div>
      <div className="chip-row">
        {(['Yes', 'No'] as const).map((t) => (
          <button
            key={t}
            className={`chip${flow.tobacco === t ? ' sel' : ''}`}
            onClick={() => flow.setTobacco(t)}
            type="button"
          >
            {t}
          </button>
        ))}
      </div>

      <div className="sec-label">ZIP code</div>
      <input
        className="fi mono"
        placeholder="27707"
        maxLength={5}
        inputMode="numeric"
        style={{ width: 120 }}
        value={flow.zip}
        onChange={(e) => flow.setZip(e.target.value.replace(/\D/g, ''))}
      />

      {unlicensed && (
        <div className="info-callout" role="region" aria-label="Out-of-state notice">
          <span className="info-icon">📍</span>
          <span className="info-text">
            <strong>We're not licensed in your state yet.</strong> Rob is currently
            licensed to help Medicare Supplement applicants in North Carolina, Texas,
            and Georgia. For Medigap in your state, call 1-800-MEDICARE
            (1-800-633-4227, TTY: 1-877-486-2048) or visit{' '}
            <a href="https://www.medicare.gov/" target="_blank" rel="noopener noreferrer">
              medicare.gov
            </a>.
          </span>
        </div>
      )}

      <button className="btn" onClick={onContinue} disabled={!canContinue} type="button">
        See your Plan G rate projection →
      </button>

      <div className="disclaimer">
        <span className="privacy-badge">🔒 Private</span>
        <br />
        Rob Simm, NPN #10447418, licensed independent agent. Not connected with or endorsed by the U.S. Government or
        Medicare.
      </div>
    </Frame>
  );
}
