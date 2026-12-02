// Koppeling met Twilio (WhatsApp), zonder extra pakketten.
//
// Nodig in Vercel:
//   TWILIO_ACCOUNT_SID       begint met "AC..."
//   TWILIO_AUTH_TOKEN        uit de Twilio Console
//   TWILIO_WHATSAPP_NUMMER   bv. whatsapp:+14155238886 (sandbox) of je eigen nummer
//   WHATSAPP_WEBHOOK_URL     de exacte URL die in Twilio staat, bv. https://fitstudiosayan.nl/api/whatsapp
import crypto from 'node:crypto';

function basisUrl() {
  return `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}`;
}

function authKop() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const geheim = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !geheim) throw new Error('TWILIO_ACCOUNT_SID of TWILIO_AUTH_TOKEN ontbreekt');
  return 'Basic ' + Buffer.from(`${sid}:${geheim}`).toString('base64');
}

// Controleert of een verzoek echt van Twilio komt (X-Twilio-Signature).
export function isEchtVanTwilio(handtekening, url, velden) {
  const geheim = process.env.TWILIO_AUTH_TOKEN;
  if (!geheim || !handtekening || !url) return false;
  const tekst = url + Object.keys(velden).sort().map((k) => k + velden[k]).join('');
  const verwacht = crypto.createHmac('sha1', geheim).update(tekst, 'utf8').digest('base64');
  const a = Buffer.from(verwacht);
  const b = Buffer.from(handtekening);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Stuurt een WhatsApp-bericht. `naar` als "whatsapp:+316..."
export async function stuurWhatsApp(naar, tekst) {
  const antwoord = await fetch(`${basisUrl()}/Messages.json`, {
    method: 'POST',
    headers: { authorization: authKop(), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ From: process.env.TWILIO_WHATSAPP_NUMMER, To: naar, Body: tekst.slice(0, 1500) }),
  });
  if (!antwoord.ok) throw new Error(`Twilio verzenden mislukt: ${antwoord.status} ${await antwoord.text()}`);
}

// Haalt het recente gesprek met een lid op uit Twilio zelf, zodat de agent
// weet waar het gesprek over ging (geen eigen database nodig).
export async function recentGesprek(lid, huidigBerichtSid, maxUren = 3) {
  const bot = process.env.TWILIO_WHATSAPP_NUMMER;
  const ophalen = async (van, naar) => {
    const params = new URLSearchParams({ From: van, To: naar, PageSize: '20' });
    const antwoord = await fetch(`${basisUrl()}/Messages.json?${params}`, { headers: { authorization: authKop() } });
    if (!antwoord.ok) return [];
    const data = await antwoord.json();
    return data.messages || [];
  };

  const [inkomend, uitgaand] = await Promise.all([ophalen(lid, bot), ophalen(bot, lid)]);
  const grens = Date.now() - maxUren * 3600_000;

  return [
    ...inkomend.map((b) => ({ rol: 'user', b })),
    ...uitgaand.map((b) => ({ rol: 'assistant', b })),
  ]
    .filter(({ b }) => b.sid !== huidigBerichtSid && b.body)
    .map(({ rol, b }) => ({ rol, tekst: b.body, tijd: new Date(b.date_sent || b.date_created).getTime() }))
    .filter((b) => b.tijd >= grens)
    .sort((a, b) => a.tijd - b.tijd)
    .slice(-12);
}
