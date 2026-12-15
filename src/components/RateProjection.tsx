// Step 2 of 5 — interactive Plan G premium projection.
//
// Sits between About (zip/age/gender/tobacco) and Meds. The widget uses the
// same three inputs the user just supplied to seed its starting state, so
// the chart is already personalized when the page mounts. Continue branches
// on flow.isOep: OEP users skip Meds + Health straight to Results (same
// bypass About.tsx implements), everyone else continues to Meds.

import { useCallback, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useFlow } from '../context/FlowContext';
import { stateForZip } from '../lib/medsupRates';
import { PROJECTION_AGES } from '../lib/projectionStats';
import { BackRow, Frame } from './Frame';
import { RateSourceDisclosure } from './RateSourceDisclosure';
import { RateProjectionWidget } from './RateProjectionWidget';
import { DentalExplainer } from './DentalExplainer';
import { BrokerStar, type StarState } from './BrokerStar';

export function RateProjection() {
  const navigate = useNavigate();
  const flow = useFlow();
  // Rates are locked for the public. They load only after the broker's
  // fingerprint star reports 'unlocked' (server-verified passkey).
  const [unlocked, setUnlocked] = useState(false);
  const [lockedAgeIdx, setLockedAgeIdx] = useState(0);
  const onStar = useCallback((s: StarState) => setUnlocked(s === 'unlocked'), []);

  // Guard: this page seeds the widget from flow state set in About. If the
  // user lands here without going through About (bookmark, refresh, external
  // link, stale URL), redirect to About so they enter the funnel from step 1.
  if (flow.zip.length !== 5 || !flow.gender) {
    return <Navigate to="/" replace />;
  }

  const state = stateForZip(flow.zip);
  const initialGender: 'M' | 'F' = flow.gender === 'Female' ? 'F' : 'M';
  // Slider only spans 65–95; clamp so anyone outside the band still lands on
  // a valid index (the widget rounds to the nearest 5-year band internally).
  const initialAge = Math.min(Math.max(flow.age || 65, 65), 95);

  const onContinue = () => {
    if (flow.isOep) {
      navigate('/results');
    } else {
      navigate('/meds');
    }
  };

  return (
    <Frame step={2}>
      <div className="rate-projection-page">
        <BackRow onClick={() => navigate('/')} />
        <div className="step-label">
          Step 2 of 5 · Your rate projection <BrokerStar onState={onStar} />
        </div>
        <h1 className="headline">
          Here's what Plan G <em>costs you</em> over time.
        </h1>
        {unlocked ? (
          <>
            <div className="sub-text">
              Toggle gender, slide your age, and pick carriers from the ranked list to compare.
              The lowest 20-year total is not always the lowest-premium carrier today.
            </div>
            <RateProjectionWidget
              state={state}
              zip={flow.zip}
              initialGender={initialGender}
              initialAge={initialAge}
            />
          </>
        ) : (
          <>
          <div className="sub-text">
            Your personalized Plan G projection comes from a licensed local broker — not a call
            center. Call (828) 761-3326 or continue and we'll match you with plans.
          </div>
          <div className="gh-ms">
            <div className="ms-slider-wrap">
              <div className="ms-age-display">
                Your age: <strong>{PROJECTION_AGES[lockedAgeIdx]}</strong>
              </div>
              <input
                type="range"
                className="ms-slider"
                min={0}
                max={PROJECTION_AGES.length - 1}
                step={1}
                value={lockedAgeIdx}
                onChange={(e) => setLockedAgeIdx(parseInt(e.target.value, 10))}
                style={
                  { ['--pct' as string]: `${(lockedAgeIdx / (PROJECTION_AGES.length - 1)) * 100}%` } as React.CSSProperties
                }
              />
              <div className="ms-age-marks">
                {PROJECTION_AGES.map((a) => (
                  <span key={a}>{a}</span>
                ))}
              </div>
              <div className="sub-text" style={{ fontSize: 12, marginTop: 8 }}>
                All rates are sourced from Medicare Plan Finder (Medicare.gov) and may vary by ZIP
                code, age, tobacco use and underwriting.
              </div>
            </div>
          </div>
          </>
        )}

        {/* Appointment + not-a-quote disclosure.
            MOVED HERE from inside RateProjectionWidget on 2026-09-18. It used
            to sit at the bottom of the widget's success branch, so all three
            of the widget's early returns — load error, still loading, and zero
            carriers — dropped it. A Texas applicant therefore saw dollar
            figures on this screen with no not-a-quote disclosure at all,
            because TX has no rows in pm_medsup_rate_public. Rendering it from
            the page instead of the widget makes it structurally impossible for
            a widget state to take it down with it. Do not move it back. */}
        <RateSourceDisclosure />

        <button className="btn" onClick={onContinue} type="button">
          {flow.isOep ? 'See your guaranteed-issue plans →' : 'Continue to medications →'}
        </button>

        {/* NAIC Medicare Supplement Insurance Minimum Standards Model Act §13
            requires the rate-methodology disclosure (community-rated vs
            issue-age-rated vs attained-age-rated) on consumer materials that
            display Medigap premiums. Kept at the bottom of the rate
            projection screen so every consumer sees it alongside the rates. */}
        <div className="rate-methodology-disclosure" style={{
          marginTop: 16,
          padding: '12px 14px',
          background: 'rgba(13,47,94,0.04)',
          borderLeft: '3px solid rgba(13,47,94,0.35)',
          borderRadius: 6,
          fontSize: 13,
          lineHeight: 1.55,
          color: 'rgba(13,47,94,0.85)',
        }}>
          <strong>How Medigap rates are set.</strong> Medicare Supplement premiums are
          filed with each state's Department of Insurance under one of three
          rate-setting methodologies: <em>attained-age-rated</em> (premium increases
          each year as you age), <em>issue-age-rated</em> (premium is fixed at the
          age you enrolled), or <em>community-rated</em> (same premium regardless
          of age). Each carrier files its own methodology, so the rate-projection
          curve above blends all three. Actual carrier-specific rate types are
          labeled next to each carrier on the Results screen.
          {/* The sample range and the carrier list below are North Carolina
              filings. Showing them to a TX or GA applicant under the words "in
              your state" is a misleading comparison under NAIC Model Act §22 —
              which is what happened until 2026-09-18. Scope them to the state
              they actually describe. */}
          {state === 'NC' && (
            <>
              {' '}Sample Plan G quotes for a 65-year-old non-tobacco applicant in North
              Carolina typically fall in the $115–$180/month range from carriers such as
              Cigna, Humana, Mutual of Omaha, Blue Cross NC, and
              Anthem. Community-rated filings are typical in North Carolina.
            </>
          )}
        </div>

        <DentalExplainer />

        <div className="disclaimer">
          <span className="privacy-badge">🔒 Rates are estimates</span>
          <br />
          Sourced from carrier filings. Actual premiums vary by exact birth date, health history,
          and carrier discounts.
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
          or call 1-800-MEDICARE for information on all of your options.
        </div>
      </div>
    </Frame>
  );
}
