// Rekenen met tijden in de tijdzone van de studio (Europe/Amsterdam),
// zonder extra pakketten. Houdt rekening met zomer- en wintertijd.
import { instellingen } from './instellingen.js';

const TZ = instellingen.tijdzone;

const onderdelen = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

// Lokale kalenderdelen van een moment: { jaar, maand, dag, uur, minuut, weekdag }
export function lokaal(datum) {
  const d = {};
  for (const p of onderdelen.formatToParts(datum)) d[p.type] = Number(p.value);
  const weekdag = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
  return { jaar: d.year, maand: d.month, dag: d.day, uur: d.hour, minuut: d.minute, seconde: d.second, weekdag };
}

// Verschil tussen lokale tijd en UTC in minuten op een bepaald moment.
function offsetMinuten(datum) {
  const l = lokaal(datum);
  const alsUtc = Date.UTC(l.jaar, l.maand - 1, l.dag, l.uur, l.minuut, l.seconde);
  return Math.round((alsUtc - Math.floor(datum.getTime() / 1000) * 1000) / 60000);
}

// Lokale datum + tijd (in de studio) naar een echt moment (Date).
export function vanLokaal(jaar, maand, dag, uur = 0, minuut = 0) {
  const gok = Date.UTC(jaar, maand - 1, dag, uur, minuut);
  let moment = gok - offsetMinuten(new Date(gok)) * 60000;
  moment = gok - offsetMinuten(new Date(moment)) * 60000;
  return new Date(moment);
}

// "2026-12-04T14:00" of "2026-12-04 14:00" (lokale tijd) -> Date, of null.
export function leesLokaal(tekst) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(String(tekst || '').trim());
  if (!m) return null;
  return vanLokaal(+m[1], +m[2], +m[3], +m[4], +m[5]);
}

// "2026-12-04" -> { jaar, maand, dag } of null
export function leesDatum(tekst) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tekst || '').trim());
  return m ? { jaar: +m[1], maand: +m[2], dag: +m[3] } : null;
}

const mooi = new Intl.DateTimeFormat('nl-NL', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

// "donderdag 4 december om 14:00"
export function mooieTijd(datum) {
  const t = mooi.format(datum);
  return / om \d/.test(t) ? t : t.replace(/ (\d{2}:\d{2})$/, ' om $1');
}

// "2026-12-04T14:00" (lokale tijd, voor Claude)
export function isoLokaal(datum) {
  const l = lokaal(datum);
  const p = (n) => String(n).padStart(2, '0');
  return `${l.jaar}-${p(l.maand)}-${p(l.dag)}T${p(l.uur)}:${p(l.minuut)}`;
}

export function tijdNaarMinuten(hhmm) {
  const [u, m] = hhmm.split(':').map(Number);
  return u * 60 + m;
}

// Volgende kalenderdag (lokaal) als { jaar, maand, dag }
export function volgendeDag({ jaar, maand, dag }) {
  const d = new Date(Date.UTC(jaar, maand - 1, dag + 1));
  return { jaar: d.getUTCFullYear(), maand: d.getUTCMonth() + 1, dag: d.getUTCDate() };
}

export function vergelijkDag(a, b) {
  return (a.jaar - b.jaar) || (a.maand - b.maand) || (a.dag - b.dag);
}
