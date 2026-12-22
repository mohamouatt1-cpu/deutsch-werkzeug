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
