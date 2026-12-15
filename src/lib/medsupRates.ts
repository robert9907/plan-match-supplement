// Client-side helpers for the rate projection widget.
//
// State derivation duplicates the prefix logic in api/rates.ts on purpose —
// the api/_lib helper pattern would import the server module client-side and
// pull @vercel/node types into the browser bundle. The list is small enough
// to keep in two places.

export type MedsupCarrier = {
  n: string;
  c: string;
  ra: string | null;
  M: Record<number, number>;
  F: Record<number, number>;
};

type SupportedState = 'NC' | 'TX' | 'GA';

const STATE_LABELS: Record<SupportedState, string> = {
  NC: 'North Carolina',
  TX: 'Texas',
  GA: 'Georgia',
};

export function stateForZip(zip: string): SupportedState {
  const n = parseInt(zip.slice(0, 3), 10);
  if (n >= 270 && n <= 289) return 'NC';
  if (n >= 750 && n <= 799) return 'TX';
  if (n === 733) return 'TX';
  if (n >= 300 && n <= 319) return 'GA';
  if (n >= 398 && n <= 399) return 'GA';
  return 'NC';
}

export function stateLabel(state: string): string {
  return STATE_LABELS[state as SupportedState] ?? state;
}

// Carrier names as filed with CMS are verbose ("Aetna Health Insurance
// Company"). At table-cell and stat-card sizes they wrap onto 2-3 lines and
// crowd out the data. Explicit map for the carriers we know about; generic
// fallback strips the common "Insurance Company"/"Life Insurance Company"
// suffixes so a new carrier that lands in the DB still renders compactly
// until someone adds a hand-tuned mapping.
const SHORT_NAME_MAP: Record<string, string> = {
  'AARP/UnitedHealthcare Insurance Company': 'AARP/UHC',
  'AARP/UnitedHealthcare Insurance Company (Select)': 'AARP/UHC Select',
  'AARP/UnitedHealthcare Insurance Company of America': 'AARP/UHC America',
  'Aetna Health Insurance Company': 'Aetna',
  'Aflac': 'Aflac',
  'AHIC': 'AHIC',
  'Blue Medicare Supplement (BCBSNC)': 'BCBSNC',
  'Cigna National Health Insurance Company': 'Cigna',
  'GPM Health and Life Insurance Company': 'GPM Health',
  'Humana Achieve Medicare Supplement': 'Humana Achieve',
  'Humana Medicare Supplement': 'Humana',
  'Medico Insurance Company': 'Medico',
};

// CMS puts the underwriting TIER in a parenthetical — "(Preferred)",
// "(Standard II)", "(Level 2)", "(Substandard)" — and it also puts the
// underwriting ENTITY in one: "(Underwritten by Washington National Insurance
// Company)", "(Omaha Insurance Company)", "(CompBenefits Insurance Company)".
// They are not the same thing and cannot be stripped alike.
//
// This used to drop every parenthetical. After the CMS tier load that put two
// rows reading "Atlantic Capital Life Assurance Company" on the board at
// $37,831 and $47,185 with nothing to tell them apart, collapsed three Medico
// tiers into one name, and left the rate disclosure telling people to look for
// "Preferred, Standard, Level 1, Level 2 or Substandard" when not one of those
// words appeared anywhere on screen. The tier is the entire point of
// publishing every filed series, so it survives; the entity does not.
//
// Bankers Life carries both at once — "(Underwritten by Washington National
// Insurance Company) (Substandard)" — so this matches each parenthetical
// separately rather than assuming there is only one.
const TIER_PAREN =
  /^(preferred|standard(\s+(i{1,3}|\d+))?|level\s+\d+|substandard|innovative|select)$/i;

export function carrierShortName(name: string): string {
  if (name in SHORT_NAME_MAP) return SHORT_NAME_MAP[name];
  const tiers: string[] = [];
  const base = name.replace(/\s*\(([^()]*)\)/g, (_match, inner: string) => {
    const t = inner.trim();
    if (TIER_PAREN.test(t)) tiers.push(t);
    return ' ';
  });
  const short = base
    .replace(/\s+Life Assurance Company\b/gi, '')
    .replace(/\s+Life Insurance Company\b/gi, '')
    .replace(/\s+Insurance Company\b/gi, '')
    .replace(/\s+Insurance Co\.?\b/gi, '')
    .replace(/\s+Medicare Supplement\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return tiers.length ? `${short} (${tiers.join(', ')})` : short;
}

interface RatesResponse {
  ok: boolean;
  state?: string;
  carriers?: MedsupCarrier[];
  error?: string;
}

// Rates are served only to a broker who has passed the fingerprint star: the
// Plan Match endpoint checks the signed unlock cookie (credentials required).
const RATES_URL = 'https://planmatch.generationhealth.me/api/broker-unlock/supp-rates';

export async function fetchMedsupCarriers(
  state: string,
  signal?: AbortSignal,
): Promise<MedsupCarrier[]> {
  const resp = await fetch(`${RATES_URL}?state=${encodeURIComponent(state)}`, {
    signal,
    credentials: 'include',
  });
  if (resp.status === 401) throw new Error('locked');
  if (!resp.ok) {
    throw new Error(`Rate fetch failed (${resp.status})`);
  }
  const json = (await resp.json()) as RatesResponse;
  if (!json.ok) throw new Error(json.error ?? 'Rate fetch failed');
  return json.carriers ?? [];
}
