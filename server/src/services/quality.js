/**
 * Data quality gate for supplier rows.
 *
 * Every row starts at 100 points. Each failed check subtracts a fixed penalty and adds a
 * reason code. The route is then decided from the score and the organisation's two thresholds:
 *
 *   hard rule hit (MISSING_NAME)          -> Reject
 *   score >= passThreshold, no reasons     -> Pass
 *   score >= passThreshold, with reasons   -> Pass with flag
 *   score >= quarantineThreshold           -> Quarantine
 *   otherwise                              -> Reject
 *
 * Everything here is a pure function (the clock and the existing data are passed in), so it can
 * be unit-tested without a database.
 */

export const REQUIRED_COLUMNS = ['name', 'country', 'email', 'tier', 'last_updated'];

export const RULES = {
  MISSING_NAME: { penalty: 100, hard: true, text: 'Supplier name is empty. A record without an identity is always rejected.' },
  MISSING_COUNTRY: { penalty: 15, text: 'Country is empty.' },
  INVALID_COUNTRY: { penalty: 20, text: 'Country is not an ISO 3166-1 alpha-2 code or a known English country name.' },
  MISSING_EMAIL: { penalty: 20, text: 'Contact email is empty.' },
  INVALID_EMAIL: { penalty: 30, text: 'Contact email is not a syntactically valid address.' },
  MISSING_TIER: { penalty: 10, text: 'Tier is empty.' },
  INVALID_TIER: { penalty: 10, text: 'Tier must be 1, 2 or 3 (also accepted: "tier 1", "T2").' },
  MISSING_DATE: { penalty: 10, text: 'last_updated is empty.' },
  INVALID_DATE: { penalty: 15, text: 'last_updated is not a real calendar date in ISO format (YYYY-MM-DD).' },
  FUTURE_DATE: { penalty: 15, text: 'last_updated is in the future.' },
  STALE_DATE: { penalty: 20, text: 'last_updated is more than 1 year old.' },
  VERY_STALE_DATE: { penalty: 35, text: 'last_updated is more than 3 years old.' },
  DUPLICATE_EXISTING: { penalty: 30, text: 'Same supplier (name + country) or same email already exists for this organisation.' },
  DUPLICATE_IN_FILE: { penalty: 30, text: 'Same supplier (name + country) or same email appears earlier in this file.' },
};

export const STALE_DAYS = 365;
export const VERY_STALE_DAYS = 365 * 3;

// ISO 3166-1 alpha-2 codes. Names are resolved through Intl.DisplayNames so we do not maintain two lists.
const ISO_CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW';

const CODE_SET = new Set(ISO_CODES.split(' '));
const NAME_TO_CODE = new Map();
try {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  for (const code of CODE_SET) {
    const n = names.of(code);
    if (n && n !== code) NAME_TO_CODE.set(n.toLowerCase(), code);
  }
} catch {
  /* Intl.DisplayNames unavailable: only alpha-2 codes will be accepted */
}
for (const [alias, code] of [
  ['usa', 'US'], ['united states of america', 'US'], ['uk', 'GB'], ['great britain', 'GB'],
  ['czech republic', 'CZ'], ['holland', 'NL'], ['uae', 'AE'], ['south korea', 'KR'],
]) NAME_TO_CODE.set(alias, code);

export function normaliseCountry(value) {
  const v = value.trim();
  if (/^[A-Za-z]{2}$/.test(v)) {
    const code = v.toUpperCase();
    return CODE_SET.has(code) ? code : null;
  }
  return NAME_TO_CODE.get(v.toLowerCase().replace(/\s+/g, ' ')) ?? null;
}

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
export function isValidEmail(value) {
  return value.length <= 254 && !value.includes('..') && !value.startsWith('.') && EMAIL_RE.test(value) && value.split('@')[0].length <= 64;
}

export function normaliseTier(value) {
  const m = /^(?:tier\s*|t)?([123])$/i.exec(value.trim());
  return m ? m[1] : null;
}

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Accepts YYYY-MM-DD or a full ISO date-time. Returns a Date or null. */
export function parseIsoDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, hh = '0', mi = '0', ss = '0'] = m;
  const year = +y, month = +mo, day = +d;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (+hh > 23 || +mi > 59 || +ss > 59) return null;
  const iso = m[4] ? value.trim().replace(' ', 'T') : `${y}-${mo}-${d}T00:00:00Z`;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const SUFFIX_RE = /\b(ltd|limited|gmbh|inc|llc|sa|ag|co|corp|corporation|bv|srl|sarl|plc)\b/g;
export function nameKey(name, country) {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(SUFFIX_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base ? `${base}|${country || ''}` : '';
}

// Control characters are removed. Values that spreadsheet software would execute as a formula
// are prefixed with an apostrophe so a later CSV export cannot carry a payload (CSV injection).
const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const defuse = (v) => (/^[=+\-@]/.test(v) ? `'${v}` : v);

export function routeFor(score, reasons, { pass, quarantine }) {
  if (reasons.some((r) => RULES[r]?.hard)) return 'Reject';
  if (score >= pass) return reasons.length ? 'Pass with flag' : 'Pass';
  if (score >= quarantine) return 'Quarantine';
  return 'Reject';
}

export const STATUS_FOR_ROUTE = {
  Pass: 'accepted',
  'Pass with flag': 'accepted',
  Quarantine: 'quarantined',
  Reject: 'rejected',
};

/**
 * Scores one CSV row.
 * @param raw        object with the five CSV columns (strings)
 * @param ctx.now    Date used for the age checks
 * @param ctx.thresholds {pass, quarantine}
 * @param ctx.existing {keys:Set, emails:Set} already stored for this organisation
 * @param ctx.seen     {keys:Set, emails:Set} earlier rows of this file (mutated)
 */
export function evaluateRow(raw, { now = new Date(), thresholds, existing, seen }) {
  const reasons = [];
  const name = clean(raw.name);
  const countryRaw = clean(raw.country);
  const emailRaw = clean(raw.email, 254).toLowerCase();
  const tierRaw = clean(raw.tier, 20);
  const dateRaw = clean(raw.last_updated, 40);

  if (!name) reasons.push('MISSING_NAME');

  let country = countryRaw;
  if (!countryRaw) reasons.push('MISSING_COUNTRY');
  else {
    const code = normaliseCountry(countryRaw);
    if (code) country = code;
    else reasons.push('INVALID_COUNTRY');
  }

  const emailOk = Boolean(emailRaw) && isValidEmail(emailRaw);
  if (!emailRaw) reasons.push('MISSING_EMAIL');
  else if (!emailOk) reasons.push('INVALID_EMAIL');

  let tier = tierRaw;
  if (!tierRaw) reasons.push('MISSING_TIER');
  else {
    const t = normaliseTier(tierRaw);
    if (t) tier = t;
    else reasons.push('INVALID_TIER');
  }

  let lastUpdatedDate = null;
  if (!dateRaw) reasons.push('MISSING_DATE');
  else {
    lastUpdatedDate = parseIsoDate(dateRaw);
    if (!lastUpdatedDate) reasons.push('INVALID_DATE');
    else {
      const ageDays = (now.getTime() - lastUpdatedDate.getTime()) / 86_400_000;
      if (ageDays < -1) reasons.push('FUTURE_DATE');
      else if (ageDays > VERY_STALE_DAYS) reasons.push('VERY_STALE_DATE');
      else if (ageDays > STALE_DAYS) reasons.push('STALE_DATE');
    }
  }

  // Duplicates: only one duplicate reason is applied per row. "Existing" wins over "in file".
  const key = nameKey(name, countryRaw && !reasons.includes('INVALID_COUNTRY') ? country : '');
  const email = emailOk ? emailRaw : '';
  const hit = (set) => (key && set.keys.has(key)) || (email && set.emails.has(email));
  if (hit(existing)) reasons.push('DUPLICATE_EXISTING');
  else if (hit(seen)) reasons.push('DUPLICATE_IN_FILE');
  if (key) seen.keys.add(key);
  if (email) seen.emails.add(email);

  const score = Math.max(0, 100 - reasons.reduce((sum, r) => sum + RULES[r].penalty, 0));
  const route = routeFor(score, reasons, thresholds);

  return {
    fields: {
      name: defuse(name),
      country: defuse(country),
      email: defuse(emailRaw),
      tier: defuse(tier),
      lastUpdated: defuse(dateRaw),
      lastUpdatedDate,
      nameKey: key,
    },
    score,
    reasons,
    route,
    status: STATUS_FOR_ROUTE[route],
  };
}
