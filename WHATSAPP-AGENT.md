# WhatsApp PT-agent – installatie

Leden appen naar het WhatsApp-nummer van de studio. De agent (Claude) zoekt hun
PT-afspraken op in Google Agenda, laat vrije momenten zien en verzet of zegt af.
Sayan krijgt bij elke wijziging en bij alles wat buiten de regels valt een
WhatsApp-melding.

## Wat de agent wel en niet doet

- Lid herkend aan telefoonnummer (lijst `LEDEN`). Onbekende nummers: vriendelijk
  antwoord + melding aan Sayan.
- Alleen afspraken met de naam van het lid in de titel, en niet groen/turquoise
  (groepslessen), roze (Dennis), geel (Chris) of grijs (geannuleerd).
- Verzetten/afzeggen alleen tot 24 uur van tevoren; daarbinnen gaat het naar Sayan.
- Alleen naar vrije tijden binnen de werktijden. De duur van de afspraak blijft gelijk.
- Afzeggen = titel wordt "Training afgezegd – …", kleur grijs, tijd weer vrij.
  Er wordt niets verwijderd.
- Nieuwe sessies boeken, prijzen, klachten e.d.: doorgestuurd naar Sayan.

Werktijden, sessieduur, afzegtermijn en kleuren pas je aan in
`lib/agent/instellingen.js`.

## Stap 1 – Claude API-sleutel

1. Ga naar https://console.anthropic.com en log in (of maak een account).
2. Zet er wat tegoed op (Billing). Bij ~20 afspraken per week zijn de kosten laag.
3. API Keys → Create Key → kopieer de sleutel (begint met `sk-ant-`).

## Stap 2 – Google Agenda koppelen (service account)

1. Ga naar https://console.cloud.google.com en maak een nieuw project, bv. "fitstudio-agent".
2. Zoek "Google Calendar API" en klik **Inschakelen**.
3. IAM en beheer → Serviceaccounts → **Serviceaccount maken** (naam bv. `whatsapp-agent`).
4. Open het serviceaccount → tabblad Sleutels → Sleutel toevoegen → **JSON**. Er wordt
   een bestand gedownload. Bewaar dit veilig, deel het met niemand en zet het niet in GitHub.
5. Open Google Agenda → instellingen van je PT-agenda → **Delen met bepaalde personen** →
   voeg het e-mailadres van het serviceaccount toe (staat in het JSON-bestand bij
   `client_email`) met recht **Wijzigingen aanbrengen in afspraken**.
6. Onder "Agenda integreren" staat de **Agenda-ID** (vaak je Gmail-adres).

## Stap 3 – Twilio

1. In de Twilio Console: kopieer **Account SID** en **Auth Token**.
2. Messaging → WhatsApp (sandbox of je eigen nummer) → bij **When a message comes in**:
   `https://fitstudiosayan.nl/api/whatsapp`, methode **POST**.
   Let op: precies dezelfde URL als bij `WHATSAPP_WEBHOOK_URL` hieronder (met of zonder `www`).
3. Sandbox: iedereen die test (ook jij, voor de meldingen) moet eerst
   `join <code>` naar het sandboxnummer sturen.

## Stap 4 – Omgevingsvariabelen in Vercel

Vercel → project → Settings → Environment Variables (Production):

| Naam | Voorbeeld |
|---|---|
| `ANTHROPIC_API_KEY` | `sk-ant-...` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `whatsapp-agent@fitstudio-agent.iam.gserviceaccount.com` |
| `GOOGLE_PRIVATE_KEY` | de hele `private_key` uit het JSON-bestand, inclusief `-----BEGIN PRIVATE KEY-----` |
| `GOOGLE_CALENDAR_ID` | `jouwnaam@gmail.com` |
| `TWILIO_ACCOUNT_SID` | `AC...` |
| `TWILIO_AUTH_TOKEN` | `...` |
| `TWILIO_WHATSAPP_NUMMER` | `whatsapp:+14155238886` (sandbox) of je eigen nummer |
| `WHATSAPP_WEBHOOK_URL` | `https://fitstudiosayan.nl/api/whatsapp` |
| `EIGENAAR_WHATSAPP` | `whatsapp:+31613003431` |
| `LEDEN` | `{"+31612345678": "Lisa", "+31687654321": {"naam": "Peter de Vries", "agenda": "Peter"}}` |

`LEDEN`: telefoonnummer → naam. Gebruik `"agenda"` als de naam in de afspraaktitel anders
is dan de voornaam. Twee leden met dezelfde voornaam? Geef ze in de agenda en hier een
unieke naam (bv. "Peter B").

Na het opslaan: **Redeploy**, zodat de nieuwe variabelen actief worden.

## Stap 5 – Testen

1. Zet jezelf als test even in `LEDEN` en maak in je agenda een afspraak "PT <jouw naam>"
   over een paar dagen.
2. App het nummer: "Kan ik mijn sessie van <dag> verzetten?"
3. Controleer de agenda en je melding.
4. Fouten zie je in Vercel → Logs (zoek op "WhatsApp").

## Later: van sandbox naar echt nummer

Voor gebruik door alle leden is een eigen WhatsApp Business-nummer via Twilio nodig
(Meta-goedkeuring). Meldingen aan Sayan buiten 24 uur na zijn laatste bericht aan het
nummer vragen dan een goedgekeurde berichtsjabloon; tot die tijd: stuur zelf af en toe
iets naar het nummer, of laat meldingen per mail lopen.
