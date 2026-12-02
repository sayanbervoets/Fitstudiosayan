// Ontvangt binnenkomende WhatsApp-berichten via de Twilio-webhook.
//
// Fase 2: het bericht gaat naar de PT-agent (lib/agent), die in Google Agenda
// kijkt en zelf verzet of afzegt. Twilio krijgt meteen een leeg antwoord terug
// (Twilio wacht maximaal 15 seconden); het echte antwoord stuurt de agent
// daarna zelf via de Twilio API.
import { after } from 'next/server';
import { beantwoord, meldAanSayan } from '@/lib/agent/agent';
import { isEchtVanTwilio, stuurWhatsApp } from '@/lib/agent/twilio';

export const maxDuration = 60;

export async function POST(verzoek) {
  const data = await verzoek.formData().catch(() => null);
  if (!data) return leegAntwoord(400);

  const velden = Object.fromEntries(data.entries());

  // Alleen berichten die echt van Twilio komen.
  const url = process.env.WHATSAPP_WEBHOOK_URL || verzoek.url;
  if (!isEchtVanTwilio(verzoek.headers.get('x-twilio-signature'), url, velden)) {
    console.warn('WhatsApp-webhook: ongeldige Twilio-handtekening');
    return leegAntwoord(403);
  }

  const van = velden.From;
  const tekst = (velden.Body || '').trim();
  const berichtSid = velden.MessageSid;
  if (!van) return leegAntwoord();

  after(async () => {
    try {
      const antwoord = tekst
        ? await beantwoord({ van, tekst, berichtSid })
        : 'Ik kan alleen tekstberichten lezen. Wil je je vraag typen?';
      await stuurWhatsApp(van, antwoord);
    } catch (fout) {
      console.error('WhatsApp-agent fout:', fout);
      await stuurWhatsApp(van, 'Er ging even iets mis aan mijn kant. Sayan is op de hoogte en neemt contact met je op.').catch(console.error);
      await meldAanSayan(`Fout bij bericht van ${van}: ${String(fout.message || fout).slice(0, 300)}`).catch(console.error);
    }
  });

  return leegAntwoord();
}

function leegAntwoord(status = 200) {
  return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
    status,
    headers: { 'content-type': 'text/xml' },
  });
}
