// De regels van de agent rond de agenda. De echte controles zitten hier in
// de code, niet alleen in de instructies aan Claude: ook als Claude zich
// vergist, kan een lid nooit de afspraak van een ander of een groepsles
// aanpassen, of iets binnen de afzegtermijn verzetten.
import { instellingen as I } from './instellingen.js';
import {
  lokaal, vanLokaal, leesLokaal, leesDatum, mooieTijd, isoLokaal,
  tijdNaarMinuten, volgendeDag, vergelijkDag,
} from './tijd.js';
import * as google from './google.js';

const UUR = 3600_000;
const MIN = 60_000;

function isAfgezegd(ev) {
  return ev.status === 'cancelled'
    || I.nietBlokkerendeKleuren.includes(ev.colorId)
    || /training afgezegd/i.test(ev.summary || '');
}

function beginEnEinde(ev) {
  if (ev.start?.dateTime) return [new Date(ev.start.dateTime), new Date(ev.end.dateTime)];
  const b = leesDatum(ev.start?.date);
  const e = leesDatum(ev.end?.date);
  if (!b || !e) return [null, null];
  return [vanLokaal(b.jaar, b.maand, b.dag), vanLokaal(e.jaar, e.maand, e.dag)];
}

// Blokkeert deze afspraak tijd van Sayan?
export function isBlokkerend(ev) {
  if (isAfgezegd(ev) || ev.transparency === 'transparent') return false;
  if (!ev.start?.dateTime) {
    const titel = (ev.summary || '').toLowerCase();
    return I.heleDagBlokkeertWoorden.some((w) => titel.includes(w));
  }
  return true;
}

function bevatNaam(titel, naam) {
  const veilig = naam.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}])${veilig}([^\\p{L}]|$)`, 'iu').test(titel || '');
}

// Is dit een PT-afspraak van dit lid (en dus iets wat het lid mag aanpassen)?
export function isAfspraakVanLid(ev, agendaNaam) {
  return Boolean(ev.start?.dateTime)
    && !isAfgezegd(ev)
    && !I.groepslesKleuren.includes(ev.colorId)
    && bevatNaam(ev.summary, agendaNaam);
}

// Vrije momenten berekenen uit een lijst afspraken (pure functie, testbaar).
export function berekenVrijeMomenten(afspraken, vanDag, totDag, nu, duurMin = I.sessieduur, negeerId = null) {
  const bezet = afspraken
    .filter((ev) => ev.id !== negeerId && isBlokkerend(ev))
    .map(beginEnEinde)
    .filter(([b, e]) => b && e);

  const vroegst = nu.getTime() + I.minimaleUrenVooraf * UUR;
  const uitkomst = [];

  for (let dag = vanDag; vergelijkDag(dag, totDag) <= 0; dag = volgendeDag(dag)) {
    const weekdag = new Date(Date.UTC(dag.jaar, dag.maand - 1, dag.dag)).getUTCDay();
    for (const [van, tot] of I.werktijden[weekdag] || []) {
      const eindBlok = tijdNaarMinuten(tot);
      for (let m = tijdNaarMinuten(van); m + duurMin <= eindBlok; m += I.stapMinuten) {
        const begin = vanLokaal(dag.jaar, dag.maand, dag.dag, Math.floor(m / 60), m % 60);
        const einde = new Date(begin.getTime() + duurMin * MIN);
        if (begin.getTime() < vroegst) continue;
        if (bezet.some(([b, e]) => b < einde && e > begin)) continue;
        uitkomst.push(begin);
      }
    }
  }
  return uitkomst;
}

function vensterVanaf(nu) {
  return [new Date(nu.getTime() - 2 * UUR), new Date(nu.getTime() + (I.dagenVooruit + 1) * 24 * UUR)];
}

function beschrijf(ev) {
  const [b, e] = beginEnEinde(ev);
  return { id: ev.id, titel: ev.summary, begin: isoLokaal(b), leesbaar: mooieTijd(b), duur_minuten: Math.round((e - b) / MIN) };
}

// ---- Acties die de agent kan doen ----

export async function afsprakenVanLid(agendaNaam, nu = new Date()) {
  const [, tot] = vensterVanaf(nu);
  const alle = await google.afsprakenTussen(nu, tot);
  return alle.filter((ev) => isAfspraakVanLid(ev, agendaNaam)).map(beschrijf);
}

export async function vrijeMomenten(vanTekst, totTekst, nu = new Date(), duurMin = I.sessieduur, negeerId = null) {
  const vandaag = lokaal(nu);
  const laatst = lokaal(new Date(nu.getTime() + I.dagenVooruit * 24 * UUR));
  let van = leesDatum(vanTekst) || { jaar: vandaag.jaar, maand: vandaag.maand, dag: vandaag.dag };
  let tot = leesDatum(totTekst) || van;
  if (vergelijkDag(van, vandaag) < 0) van = { jaar: vandaag.jaar, maand: vandaag.maand, dag: vandaag.dag };
  if (vergelijkDag(tot, laatst) > 0) tot = { jaar: laatst.jaar, maand: laatst.maand, dag: laatst.dag };
  if (vergelijkDag(van, tot) > 0) return { momenten: [], opmerking: `Er kan maximaal ${I.dagenVooruit} dagen vooruit gepland worden.` };

  const afspraken = await google.afsprakenTussen(
    vanLokaal(van.jaar, van.maand, van.dag),
    (({ jaar, maand, dag }) => vanLokaal(jaar, maand, dag))(volgendeDag(tot)),
  );
  const momenten = berekenVrijeMomenten(afspraken, van, tot, nu, duurMin, negeerId);
  return {
    momenten: momenten.slice(0, 60).map((m) => ({ begin: isoLokaal(m), leesbaar: mooieTijd(m) })),
    afgekapt: momenten.length > 60,
  };
}

async function controleerEigendom(agendaNaam, id, nu) {
  let ev;
  try {
    ev = await google.haalAfspraak(id);
  } catch {
    return { fout: 'Deze afspraak bestaat niet (meer).' };
  }
  if (!isAfspraakVanLid(ev, agendaNaam)) {
    return { fout: 'Deze afspraak hoort niet bij dit lid of is geen PT-afspraak. Niet aanpassen.' };
  }
  const [begin] = beginEnEinde(ev);
  if (begin.getTime() < nu.getTime() + I.minimaleUrenVooraf * UUR) {
    return {
      fout: `Deze afspraak begint binnen ${I.minimaleUrenVooraf} uur. Het lid mag hem niet zelf aanpassen; leg het voor aan Sayan.`,
      binnenTermijn: true,
    };
  }
  return { ev };
}

export async function verzetAfspraak(agendaNaam, id, nieuweBeginTekst, nu = new Date()) {
  const { ev, fout, binnenTermijn } = await controleerEigendom(agendaNaam, id, nu);
  if (fout) return { gelukt: false, fout, binnenTermijn };

  const nieuwBegin = leesLokaal(nieuweBeginTekst);
  if (!nieuwBegin) return { gelukt: false, fout: 'Nieuwe tijd niet begrepen; gebruik JJJJ-MM-DDTUU:MM.' };

  const [oudBegin, oudEinde] = beginEnEinde(ev);
  const duur = Math.round((oudEinde - oudBegin) / MIN);
  const datumTekst = isoLokaal(nieuwBegin).slice(0, 10);
  const { momenten } = await vrijeMomenten(datumTekst, datumTekst, nu, duur, ev.id);
  if (!momenten.some((m) => m.begin === isoLokaal(nieuwBegin))) {
    return {
      gelukt: false,
      fout: 'Dat tijdstip is niet vrij of valt buiten de werktijden.',
      vrij_op_die_dag: momenten.map((m) => m.leesbaar),
    };
  }

  const nieuwEinde = new Date(nieuwBegin.getTime() + duur * MIN);
  await google.wijzigAfspraak(ev.id, {
    start: { dateTime: nieuwBegin.toISOString(), timeZone: I.tijdzone },
    end: { dateTime: nieuwEinde.toISOString(), timeZone: I.tijdzone },
  });
  return { gelukt: true, van: mooieTijd(oudBegin), naar: mooieTijd(nieuwBegin) };
}

export async function zegAfspraakAf(agendaNaam, id, nu = new Date()) {
  const { ev, fout, binnenTermijn } = await controleerEigendom(agendaNaam, id, nu);
  if (fout) return { gelukt: false, fout, binnenTermijn };

  const [begin] = beginEnEinde(ev);
  await google.wijzigAfspraak(ev.id, {
    summary: I.afgezegdPrefix + (ev.summary || ''),
    colorId: I.afgezegdKleur,
    transparency: 'transparent',
  });
  return { gelukt: true, afgezegd: mooieTijd(begin) };
}
