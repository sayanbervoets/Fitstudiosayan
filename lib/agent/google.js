// Koppeling met Google Agenda via een service account (zonder extra pakketten).
//
// Nodig in Vercel:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL  bv. whatsapp-agent@mijn-project.iam.gserviceaccount.com
//   GOOGLE_PRIVATE_KEY            de "private_key" uit het JSON-sleutelbestand
//   GOOGLE_CALENDAR_ID            je agenda-ID (meestal je Gmail-adres)
import crypto from 'node:crypto';

let token = null;
let tokenGeldigTot = 0;

function base64url(invoer) {
  return Buffer.from(invoer).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function haalToken() {
  if (token && Date.now() < tokenGeldigTot - 60_000) return token;

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const sleutel = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (!email || !sleutel) throw new Error('GOOGLE_SERVICE_ACCOUNT_EMAIL of GOOGLE_PRIVATE_KEY ontbreekt');

  const nu = Math.floor(Date.now() / 1000);
  const kop = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const inhoud = base64url(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/calendar.events',
    aud: 'https://oauth2.googleapis.com/token',
    iat: nu,
    exp: nu + 3600,
  }));
  const handtekening = crypto.createSign('RSA-SHA256').update(`${kop}.${inhoud}`).sign(sleutel);
  const jwt = `${kop}.${inhoud}.${base64url(handtekening)}`;

  const antwoord = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  const data = await antwoord.json();
  if (!antwoord.ok) throw new Error(`Google-token mislukt: ${JSON.stringify(data)}`);

  token = data.access_token;
  tokenGeldigTot = Date.now() + data.expires_in * 1000;
  return token;
}

function agendaUrl(pad = '') {
  const id = process.env.GOOGLE_CALENDAR_ID;
  if (!id) throw new Error('GOOGLE_CALENDAR_ID ontbreekt');
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events${pad}`;
}

async function verzoek(url, opties = {}) {
  const antwoord = await fetch(url, {
    ...opties,
    headers: { authorization: `Bearer ${await haalToken()}`, 'content-type': 'application/json', ...(opties.headers || {}) },
  });
  const data = await antwoord.json().catch(() => ({}));
  if (!antwoord.ok) throw new Error(`Google Agenda-fout ${antwoord.status}: ${JSON.stringify(data)}`);
  return data;
}

// Alle (losse) afspraken tussen twee momenten.
export async function afsprakenTussen(van, tot) {
  const alle = [];
  let pagina;
  do {
    const params = new URLSearchParams({
      timeMin: van.toISOString(),
      timeMax: tot.toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '250',
    });
    if (pagina) params.set('pageToken', pagina);
    const data = await verzoek(`${agendaUrl()}?${params}`);
    alle.push(...(data.items || []));
    pagina = data.nextPageToken;
  } while (pagina);
  return alle;
}

export async function haalAfspraak(id) {
  return verzoek(agendaUrl(`/${encodeURIComponent(id)}`));
}

// Past een afspraak aan. sendUpdates=none: er gaan geen Google-mails naar gasten.
export async function wijzigAfspraak(id, wijzigingen) {
  return verzoek(agendaUrl(`/${encodeURIComponent(id)}?sendUpdates=none`), {
    method: 'PATCH',
    body: JSON.stringify(wijzigingen),
  });
}
