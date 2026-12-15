import type { FlowState } from '../context/FlowContext';
import { cookieGet } from './analytics';
import type { SubmitResult } from './submitApplication';

// Shopper quote request -> POST /api/enroll with requestType 'quote_request'.
// No carrier, MBI or signature: the broker prepares quotes himself.
export async function submitQuoteRequest(
  flow: FlowState,
  age: number,
  range: { lo: number | null; hi: number | null },
): Promise<SubmitResult> {
  const sc = flow.scoring;
  const payload = {
    requestType: 'quote_request' as const,
    firstName: flow.application.firstName,
    lastName: flow.application.lastName,
    phone: flow.application.phone,
    email: flow.application.email,
    zip: flow.zip,
    product: 'supplement' as const,
    carrier: 'Pending broker quote',
    planLetter: 'G' as const,
    qualificationScore: sc?.overall ?? null,
    rateClassPredicted: null,
    rateRangeLow: range.lo,
    rateRangeHigh: range.hi,
    mbiNumber: '',
    securityPin: '',
    dobMonth: flow.dob.month,
    dobDay: flow.dob.day,
    dobYear: flow.dob.year,
    age,
    gender: flow.gender,
    tobaccoUse: flow.tobacco,
    heightInches: flow.heightIn,
    weightLbs: flow.weightLbs,
    buildClass: sc?.buildClassLabel ?? null,
    enrollmentPrompt: flow.prompt,
    authChecks: [false, false, false, false, flow.application.authChecks[4]],
    tcpaConsentAt: flow.application.tcpaConsentAt ?? null,
    signedAt: null,
    ghVid: cookieGet('gh_vid'),
    ghSid: cookieGet('gh_sid'),
    context: {
      medications: flow.meds.map((m) => ({
        name: m.name,
        dose: m.dose,
        status: m.status,
        statusText: m.statusText,
        ...(m.rxcui ? { rxcui: m.rxcui } : {}),
      })),
      healthAnswers: flow.health as unknown as Record<string, unknown>,
      clusterCounts: sc
        ? Object.fromEntries(Object.entries(sc.clusters).filter(([, v]) => v > 0))
        : {},
      comboFlags: sc?.comboFlags ?? [],
      providers: flow.providers.map((p) => ({
        name: p.name,
        ...(p.npi ? { npi: p.npi } : {}),
        ...(p.specialty ? { specialty: p.specialty } : {}),
        ...(p.address ? { address: p.address } : {}),
      })),
    },
  };

  const resp = await fetch('/api/enroll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const raw = await resp.text();
  try {
    return JSON.parse(raw) as SubmitResult;
  } catch {
    return {
      ok: false,
      errors: [{ field: '_server', message: `Server returned ${resp.status}. Please call (828) 761-3326.` }],
    };
  }
}
