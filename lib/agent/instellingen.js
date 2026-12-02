// Instellingen van de WhatsApp-agent. Pas deze waarden gerust aan.
//
// Geheime gegevens (sleutels, telefoonnummers van leden) staan NIET hier,
// want deze repo is openbaar. Die staan als omgevingsvariabelen in Vercel;
// zie WHATSAPP-AGENT.md.

export const instellingen = {
  tijdzone: 'Europe/Amsterdam',

  // Wanneer leden een PT-sessie mogen plannen. 0 = zondag, 1 = maandag ... 6 = zaterdag.
  // Per dag één of meer blokken ['van', 'tot'].
  werktijden: {
    1: [['07:00', '20:00']],
    2: [['07:00', '20:00']],
    3: [['07:00', '20:00']],
    4: [['07:00', '20:00']],
    5: [['07:00', '20:00']],
    6: [['08:00', '12:00']],
    0: [],
  },

  // Standaardduur van een PT-sessie in minuten (bij verzetten wordt de
  // duur van de bestaande afspraak aangehouden).
  sessieduur: 60,

  // Sessies beginnen op het hele of halve uur.
  stapMinuten: 30,

  // Tot hoeveel uur van tevoren een lid zelf mag verzetten of afzeggen.
  // Daarbinnen gaat het verzoek naar Sayan.
  minimaleUrenVooraf: 24,

  // Hoe ver vooruit de agent kijkt.
  dagenVooruit: 28,

  // Agenda-afspraakkleuren (Google colorId) die NIET van Sayan zijn of
  // geannuleerd zijn. Deze blokkeren geen tijd voor Sayan en worden nooit
  // aangepast door de agent.
  //   4 = roze (Dennis), 5 = geel (Chris), 8 = grijs (geannuleerd)
  nietBlokkerendeKleuren: ['4', '5', '8'],

  // Kleuren van groepslessen: blokkeren wel tijd, maar zijn geen
  // PT-afspraak van een lid en worden dus nooit verzet of afgezegd.
  //   2 / 10 = groen, 7 = turquoise
  groepslesKleuren: ['2', '10', '7'],

  // Zo wordt een afgezegde sessie gemarkeerd (sluit aan op de telling
  // van lessen: grijs + "Training afgezegd" telt niet mee).
  afgezegdPrefix: 'Training afgezegd – ',
  afgezegdKleur: '8',

  // Hele-dag-afspraken met deze woorden in de titel blokkeren de hele dag.
  heleDagBlokkeertWoorden: ['vrij', 'vakantie', 'afwezig', 'gesloten', 'dicht', 'ziek'],

  // Claude-model voor de agent.
  model: 'claude-sonnet-5-5',
};
