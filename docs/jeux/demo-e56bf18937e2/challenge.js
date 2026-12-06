// Generic: the "challenge a friend" link codec. ?d=YYYYMMDD&s=<score>&n=<name>&l=<level>&x=<difficulty>
// Everything read from the URL is untrusted: the date must be a real date, the
// score is clamped, the name keeps letters, digits and spaces only (max 16),
// the level is one digit 1-9, the difficulty 'simple', 'hard' or the default
// ('normal', also for old links without x=). Callers still render the name with textContent, never innerHTML.
export const NAME_MAX = 16;
const MAX_SCORE = 9999999;

export function cleanName(v) {
  return String(v || '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
}

function cleanDate(v) {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(v || ''));
  if (!m) return '';
  const y = +m[1], mo = +m[2], d = +m[3], t = new Date(y, mo - 1, d);
  if (y < 2024 || y > 2100 || t.getMonth() !== mo - 1 || t.getDate() !== d) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export const cleanLevel = (v) => (/^[1-9]$/.test(String(v)) ? +v : 1);
export const cleanDiff = (v) => (v === 'hard' || v === 'simple' ? v : 'normal');

// -> { date, score, name, level, diff } (score 0 = a date-only link) or null when unusable
export function readChallenge(search) {
  const q = new URLSearchParams(search), date = cleanDate(q.get('d'));
  if (!date) return null;
  const s = Math.floor(Number(q.get('s')));
  return { date, score: Number.isFinite(s) && s > 0 ? Math.min(MAX_SCORE, s) : 0, name: cleanName(q.get('n')), level: cleanLevel(q.get('l')), diff: cleanDiff(q.get('x')) };
}

export function challengeUrl(base, date, score, name, level = 1, diff = 'normal') {
  const u = new URL(base);
  u.search = '';
  u.searchParams.set('d', date.replace(/-/g, ''));
  u.searchParams.set('s', String(Math.max(0, Math.min(MAX_SCORE, Math.round(score)))));
  const n = cleanName(name);
  if (n) u.searchParams.set('n', n);
  if (cleanLevel(level) > 1) u.searchParams.set('l', String(cleanLevel(level)));
  if (cleanDiff(diff) !== 'normal') u.searchParams.set('x', cleanDiff(diff));
  return u.href;
}
