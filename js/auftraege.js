// Anweisungen an Gemini und die Form der Antworten.

export const SCHEMA_TIPPS = {
  type: "object",
  properties: {
    gehoert: { type: "string", description: "Wörtlich, was in der Aufnahme zu hören ist. Leer, wenn nichts zu verstehen ist." },
    verstanden: { type: "boolean", description: "true, wenn der vorgegebene Text im Wesentlichen zu hören ist." },
    tipps: {
      type: "array",
      description: "Kein, ein oder zwei Tipps, das Wichtigste zuerst.",
      items: {
        type: "object",
        properties: {
          stelle: { type: "string", description: "Das betroffene Wort oder die Wortgruppe aus dem Text." },
          tipp: { type: "string", description: "Ein bis zwei einfache Sätze: was zu hören war und was genau zu tun ist." },
        },
        required: ["stelle", "tipp"],
      },
    },
  },
  required: ["gehoert", "verstanden", "tipps"],
};

export const auftragTipps = (text) => `Du hilfst einer Person auf C1-Niveau, beim Sprechen natürlicher nach Deutsch zu klingen.
Die Person liest in der Aufnahme diesen Text vor:
"""
${text}
"""
Höre zuerst genau hin und schreibe auf, was wirklich zu hören ist. Ist der Text nicht zu hören oder unverständlich, setze verstanden auf false und gib keine Tipps.

Achte in dieser Reihenfolge auf:
1. Verständlichkeit
2. Wortbetonung
3. Satzmelodie und Pausen
4. einzelne Laute

Regeln:
- Höchstens zwei Tipps. Keine Tipps sind eine gute Antwort, wenn die Aufnahme natürlich klingt.
- Melde nur, was in der Aufnahme deutlich zu hören ist. Rate nicht und erfinde keine Fehler.
- Ein Akzent an sich ist kein Fehler.
- Sage konkret, was zu tun ist. Zeige betonte Silben in Großbuchstaben, zum Beispiel „beZAHLT“.
- Schreibe freundlich, einfach und nur auf Deutsch. Keine Noten, keine Punkte, keine Übersetzungen.`;

const TEXTLISTE = (description) => ({ type: "array", items: { type: "string" }, description });

export const SCHEMA_WORT = {
  type: "object",
  properties: {
    gefunden: { type: "boolean", description: "true nur, wenn es das Wort oder die Wendung im Deutschen genau so gibt." },
    vorschlag: { type: "string", description: "Bei einem Tippfehler das richtige Wort, sonst leer." },
    wort: { type: "string", description: "Grundform des Wortes oder der Wendung." },
    wortart: { type: "string", description: "Zum Beispiel Nomen, Verb, Adjektiv, Adverb oder Wendung." },
    artikel: { type: "string", description: "Nur bei Nomen: der, die oder das. Sonst leer." },
    plural: { type: "string", description: "Nur bei Nomen: Plural ohne Artikel. Sonst leer." },
    betonung: { type: "string", description: "Das Wort mit der betonten Silbe in Großbuchstaben." },
    lautschrift: { type: "string", description: "Lautschrift nach IPA, ohne Klammern." },
    bedeutungen: {
      type: "array",
      description: "Eine bis drei Bedeutungen, die häufigste zuerst. Leer, wenn nicht gefunden.",
      items: {
        type: "object",
        properties: {
          erklaerung: { type: "string", description: "Ein bis zwei einfache Sätze." },
          sprachebene: { type: "string", enum: ["umgangssprachlich", "neutral", "gehoben", "fachsprachlich"] },
          beispiele: {
            type: "object",
            properties: { alltag: { type: "string" }, beruf: { type: "string" }, schule: { type: "string" } },
            required: ["alltag", "beruf", "schule"],
          },
          synonyme: TEXTLISTE("Höchstens vier. Leer, wenn es keine passenden gibt."),
          gegenteile: TEXTLISTE("Höchstens drei. Leer, wenn es keine passenden gibt."),
          verbindungen: TEXTLISTE("Zwei bis fünf typische Verbindungen, zum Beispiel „eine Entscheidung treffen“."),
        },
        required: ["erklaerung", "sprachebene", "beispiele", "synonyme", "gegenteile", "verbindungen"],
      },
    },
  },
  required: ["gefunden", "vorschlag", "wort", "wortart", "artikel", "plural", "betonung", "lautschrift", "bedeutungen"],
};

export const auftragWort = (wort) => `Du bist ein einsprachiges deutsches Wörterbuch für eine Person auf C1-Niveau.
Erkläre dieses Wort oder diese Wendung:
"""
${wort}
"""

Regeln:
- Schreibe nur auf Deutsch. Gib keine Übersetzung in andere Sprachen an.
- Erkläre mit einfachen, kurzen Sätzen. Benutze dabei weder das Wort selbst noch ein Wort aus derselben Familie.
- Nenne höchstens drei Bedeutungen, nur wirklich gebräuchliche, die häufigste zuerst. Trenne nur Bedeutungen, die sich klar unterscheiden.
- Schreibe pro Bedeutung je einen natürlichen Beispielsatz aus Alltag, Beruf und Berufsschule. Passt ein Bereich nicht, lass ihn leer.
- Hat ein Nomen je nach Bedeutung verschiedene Pluralformen, nenne alle mit kurzer Angabe, zum Beispiel „Bänke (zum Sitzen), Banken (für Geld)“.
- Eine gebeugte Form, zum Beispiel „ging“ oder „Häuser“, gilt als gefunden. Erkläre dann die Grundform.
- Fehlende Großschreibung ist kein Tippfehler.
- Ist es ein Tippfehler, setze gefunden auf false und nenne das richtige Wort als vorschlag.
- Gibt es das Wort im Deutschen nicht, setze gefunden auf false und lass vorschlag leer. Erfinde nichts.
- Lass Felder leer, wenn sie nicht passen oder du nicht sicher bist.`;
