// De WhatsApp-agent zelf: Claude leest het bericht, gebruikt de agenda-tools
// en schrijft een antwoord terug.
//
// Nodig in Vercel:
//   ANTHROPIC_API_KEY   je Claude API-sleutel
//   EIGENAAR_WHATSAPP   jouw eigen nummer, bv. whatsapp:+31613003431
//   LEDEN               JSON met nummers en namen, bv.
//                       {"+31612345678": "Lisa", "+31687654321": {"naam": "Peter de Vries", "agenda": "Peter"}}
//                       "agenda" = hoe de naam in de titel van de afspraak staat (standaard gelijk aan naam).
import { instellingen as I } from './instellingen.js';
import { mooieTijd, isoLokaal } from './tijd.js';
import * as agenda from './agenda.js';
import { stuurWhatsApp, recentGesprek } from './twilio.js';

function nummer(tekst) {
  return String(tekst || '').replace(/^whatsapp:/, '').replace(/[\s-]/g, '');
}

export function zoekLid(van) {
  let leden = {};
  try {
    leden = JSON.parse(process.env.LEDEN || '{}');
  } catch {
    console.error('LEDEN is geen geldige JSON');
  }
  for (const [nr, waarde] of Object.entries(leden)) {
    if (nummer(nr) !== nummer(van)) continue;
    const naam = typeof waarde === 'string' ? waarde : waarde.naam;
    const agendaNaam = (typeof waarde === 'object' && waarde.agenda) || naam.split(' ')[0];
    return { naam, agendaNaam };
  }
  return null;
}

export async function meldAanSayan(tekst) {
  const eigenaar = process.env.EIGENAAR_WHATSAPP;
  if (!eigenaar) {
    console.error('EIGENAAR_WHATSAPP ontbreekt; melding:', tekst);
    return;
  }
  await stuurWhatsApp(eigenaar, `🤖 PT-agent: ${tekst}`);
}

const tools = [
  {
    name: 'mijn_afspraken',
    description: 'Geeft de komende PT-afspraken van dit lid (met id, begin en duur).',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'vrije_momenten',
    description: 'Geeft vrije momenten voor een PT-sessie tussen twee datums (inclusief). Datums als JJJJ-MM-DD.',
    input_schema: {
      type: 'object',
      properties: {
        van_datum: { type: 'string', description: 'JJJJ-MM-DD' },
        tot_datum: { type: 'string', description: 'JJJJ-MM-DD' },
      },
      required: ['van_datum', 'tot_datum'],
    },
  },
  {
    name: 'verzet_afspraak',
    description: 'Verzet een afspraak van dit lid naar een nieuw begintijdstip. Alleen gebruiken als het lid duidelijk heeft gekozen.',
    input_schema: {
      type: 'object',
      properties: {
        afspraak_id: { type: 'string' },
        nieuw_begin: { type: 'string', description: 'Lokale tijd als JJJJ-MM-DDTUU:MM' },
      },
      required: ['afspraak_id', 'nieuw_begin'],
    },
  },
  {
    name: 'zeg_afspraak_af',
    description: 'Zegt een afspraak van dit lid af. Alleen gebruiken als het lid duidelijk wil afzeggen.',
    input_schema: {
      type: 'object',
      properties: { afspraak_id: { type: 'string' } },
      required: ['afspraak_id'],
    },
  },
  {
    name: 'meld_aan_sayan',
    description: 'Stuurt Sayan een melding als iets buiten de regels valt, onduidelijk is of een persoonlijke reactie nodig heeft.',
    input_schema: {
      type: 'object',
      properties: { samenvatting: { type: 'string', description: 'Korte samenvatting voor Sayan, inclusief wat het lid wil.' } },
      required: ['samenvatting'],
    },
  },
];

function systeemPrompt(lid, nu) {
  return `Je bent de WhatsApp-assistent van Fitstudio Sayan in Oudehaske. Je helpt leden met hun personal training (PT) afspraken bij Sayan.

Je spreekt nu met: ${lid.naam}.
Het is nu ${mooieTijd(nu)} (${isoLokaal(nu)}, Nederlandse tijd).

Wat je mag doen:
- Afspraken van dit lid opzoeken, vrije momenten laten zien, een afspraak verzetten of afzeggen.
- Een lid mag tot ${I.minimaleUrenVooraf} uur van tevoren zelf verzetten of afzeggen. Daarbinnen pas je niets aan: je meldt het aan Sayan en laat het lid weten dat Sayan contact opneemt.
- Nieuwe of extra sessies boeken, prijzen, abonnementen, klachten, blessures of andere vragen: meld het aan Sayan en zeg dat hij erop terugkomt.

Werkwijze:
- Kijk altijd eerst met mijn_afspraken welke afspraak het lid bedoelt. Bij twijfel welke afspraak: vraag het.
- Voordat je verzet: laat een paar passende vrije momenten zien en laat het lid kiezen. Verzet pas als het lid duidelijk een tijd heeft gekozen.
- Voordat je afzegt: zeg af als het lid dat duidelijk vraagt; vraag of het lid ook een nieuw moment wil.
- Verzin nooit tijden: gebruik alleen tijden uit vrije_momenten.
- Bevestig na een wijziging kort wat er nu in de agenda staat.

Stijl: Nederlands, vriendelijk en kort, zoals een WhatsApp-bericht van de studio. Geen opsommingen met kopjes, hooguit een kort lijstje tijden. Gebruik de voornaam. Onderteken niet.`;
}

async function voerToolUit(naam, invoer, lid, nu) {
  switch (naam) {
    case 'mijn_afspraken':
      return { afspraken: await agenda.afsprakenVanLid(lid.agendaNaam, nu) };
    case 'vrije_momenten':
      return agenda.vrijeMomenten(invoer.van_datum, invoer.tot_datum, nu);
    case 'verzet_afspraak': {
      const r = await agenda.verzetAfspraak(lid.agendaNaam, invoer.afspraak_id, invoer.nieuw_begin, nu);
      if (r.gelukt) await meldAanSayan(`${lid.naam} heeft verzet: ${r.van} → ${r.naar}`).catch(console.error);
      return r;
    }
    case 'zeg_afspraak_af': {
      const r = await agenda.zegAfspraakAf(lid.agendaNaam, invoer.afspraak_id, nu);
      if (r.gelukt) await meldAanSayan(`${lid.naam} heeft afgezegd: ${r.afgezegd}`).catch(console.error);
      return r;
    }
    case 'meld_aan_sayan':
      await meldAanSayan(`Vraag van ${lid.naam}: ${invoer.samenvatting}`);
      return { verzonden: true };
    default:
      return { fout: `Onbekende tool ${naam}` };
  }
}

async function vraagClaude(berichten, systeem) {
  const antwoord = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: I.model, max_tokens: 1024, system: systeem, tools, messages: berichten }),
  });
  const data = await antwoord.json();
  if (!antwoord.ok) throw new Error(`Claude-fout ${antwoord.status}: ${JSON.stringify(data)}`);
  return data;
}

// Zet het eerdere gesprek om naar berichten voor Claude (moet met 'user' beginnen
// en rollen moeten afwisselen).
function bouwGeschiedenis(eerder, nieuweTekst) {
  const lijst = [];
  for (const { rol, tekst } of [...eerder, { rol: 'user', tekst: nieuweTekst }]) {
    if (!lijst.length && rol !== 'user') continue;
    const laatste = lijst[lijst.length - 1];
    if (laatste && laatste.role === rol) laatste.content += `\n${tekst}`;
    else lijst.push({ role: rol, content: tekst });
  }
  return lijst;
}

// Verwerkt één binnenkomend bericht en geeft de antwoordtekst terug.
export async function beantwoord({ van, tekst, berichtSid, nu = new Date() }) {
  const lid = zoekLid(van);
  if (!lid) {
    await meldAanSayan(`Bericht van onbekend nummer ${nummer(van)}: "${tekst.slice(0, 300)}"`).catch(console.error);
    return 'Hoi! Dit nummer is voor het plannen van PT-afspraken van leden van Fitstudio Sayan. Ik herken je nummer nog niet; Sayan neemt contact met je op.';
  }

  const eerder = await recentGesprek(van, berichtSid).catch(() => []);
  const berichten = bouwGeschiedenis(eerder, tekst);
  const systeem = systeemPrompt(lid, nu);

  for (let ronde = 0; ronde < 8; ronde++) {
    const antwoord = await vraagClaude(berichten, systeem);
    berichten.push({ role: 'assistant', content: antwoord.content });

    const gebruik = antwoord.content.filter((b) => b.type === 'tool_use');
    if (antwoord.stop_reason !== 'tool_use' || !gebruik.length) {
      return antwoord.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
        || 'Sorry, ik begreep je niet helemaal. Kun je het anders zeggen?';
    }

    const resultaten = [];
    for (const t of gebruik) {
      let uitkomst;
      try {
        uitkomst = await voerToolUit(t.name, t.input, lid, nu);
      } catch (fout) {
        console.error(fout);
        uitkomst = { fout: 'Technische fout bij de agenda. Meld het aan Sayan.' };
      }
      resultaten.push({ type: 'tool_result', tool_use_id: t.id, content: JSON.stringify(uitkomst) });
    }
    berichten.push({ role: 'user', content: resultaten });
  }

  await meldAanSayan(`Gesprek met ${lid.naam} liep vast. Laatste bericht: "${tekst.slice(0, 300)}"`).catch(console.error);
  return 'Ik kom er even niet uit. Sayan neemt contact met je op!';
}
