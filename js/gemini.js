// Anfragen an die Gemini-API, direkt aus dem Browser.
// Wichtig: Kein Api-Revision-Header, sonst lehnt Google Browser-Anfragen mit 403 ab.

const ADRESSE = "https://generativelanguage.googleapis.com/v1beta/interactions";
// Gratis-Limits pro Tag (Stand 22.12.2026): Flash-Lite 500, Flash 20, jede Stimme 10.
// Deshalb ist Flash-Lite der Normalfall und Flash nur für die Aussprache-Tipps zuerst dran.
const SPARSAM = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
const GRUENDLICH = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const STIMMEN = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
const ZEITLIMIT_MS = 40_000;

const FEHLERTEXTE = {
  offline: "Keine Internetverbindung. Deine Lernliste funktioniert trotzdem.",
  limit: "Das kostenlose Limit ist gerade erreicht. Versuch es in einer Minute noch einmal. Klappt es dann nicht, geht es morgen Vormittag weiter.",
  schluessel: "Dein Schlüssel funktioniert nicht. Prüfe ihn in den Einstellungen.",
  ueberlastet: "Gemini ist gerade überlastet. Versuch es gleich noch einmal.",
  antwort: "Die Antwort war unvollständig. Versuch es bitte noch einmal.",
};

export class GeminiFehler extends Error {
  constructor(art) {
    super(art);
    this.name = "GeminiFehler";
    this.art = art;
  }
}

export function fehlertext(fehler) {
  return FEHLERTEXTE[fehler?.art] ?? "Etwas ist schiefgelaufen. Versuch es bitte noch einmal.";
}

async function fehlerart(antwort) {
  if (antwort.status === 401 || antwort.status === 403) return "schluessel";
  if (antwort.status === 429) return "limit";
  if (antwort.status >= 500) return "ueberlastet";
  const text = await antwort.text().catch(() => "");
  return /api key/i.test(text) ? "schluessel" : "antwort";
}

async function sende(schluessel, inhalt, fetchFn) {
  if (!schluessel) throw new GeminiFehler("schluessel");
  let antwort;
  let daten;
  try {
    antwort = await fetchFn(ADRESSE, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": schluessel },
      body: JSON.stringify({ ...inhalt, store: false }),
      signal: AbortSignal.timeout(ZEITLIMIT_MS),
    });
    if (antwort.ok) daten = await antwort.json();
  } catch (fehler) {
    if (fehler?.name === "TimeoutError" || fehler?.name === "AbortError") throw new GeminiFehler("ueberlastet");
    throw new GeminiFehler(fehler instanceof SyntaxError ? "antwort" : "offline");
  }
  if (!antwort.ok) throw new GeminiFehler(await fehlerart(antwort));
  if (daten?.status !== "completed") throw new GeminiFehler("antwort");
  return daten;
}

function letzterInhalt(daten, typ) {
  const ausgabe = (daten.steps ?? []).filter((s) => s.type === "model_output").at(-1);
  return (ausgabe?.content ?? []).filter((c) => c.type === typ);
}

// Fragt die Modelle der Reihe nach, wenn eines am Limit oder überlastet ist.
async function mitErsatz(modelle, frage) {
  let letzterFehler;
  for (const model of modelle) {
    try {
      return await frage(model);
    } catch (fehler) {
      if (fehler.art !== "limit" && fehler.art !== "ueberlastet") throw fehler;
      letzterFehler = fehler;
    }
  }
  throw letzterFehler;
}

export function frageJson({ schluessel, eingabe, schema, gruendlich = false, fetchFn = fetch }) {
  return mitErsatz(gruendlich ? GRUENDLICH : SPARSAM, async (model) => {
    const daten = await sende(schluessel, {
      model,
      input: eingabe,
      response_format: { type: "text", mime_type: "application/json", schema },
    }, fetchFn);
    try {
      return JSON.parse(letzterInhalt(daten, "text").map((c) => c.text).join(""));
    } catch {
      throw new GeminiFehler("antwort");
    }
  });
}

export function frageStimme({ schluessel, text, langsam = false, fetchFn = fetch }) {
  const teil = { type: "text", text };
  if (langsam) teil.annotations = [{ type: "speech_metadata", style: "langsam und deutlich" }];
  return mitErsatz(STIMMEN, async (model) => {
    const daten = await sende(schluessel, {
      model,
      input: [{ type: "user_input", content: [teil] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: "Kore" }] },
    }, fetchFn);
    const audio = letzterInhalt(daten, "audio").at(-1)?.data;
    if (!audio) throw new GeminiFehler("antwort");
    return audio;
  });
}
