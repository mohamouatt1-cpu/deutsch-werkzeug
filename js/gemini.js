// Anfragen an die Gemini-API, direkt aus dem Browser.
// Wichtig: Kein Api-Revision-Header, sonst lehnt Google Browser-Anfragen mit 403 ab.

const ADRESSE = "https://generativelanguage.googleapis.com/v1beta/interactions";
// Gratis-Limits pro Tag (Stand 22.12.2026): 3.5 Flash-Lite 500, 3.8 Flash 20, jede Stimme 10.
// Deshalb sind die Flash-Lite-Modelle der Normalfall und Flash nur für die Aussprache-Tipps zuerst dran.
// Im Gratis-Zugang sind einzelne Modelle oft überlastet (503), daher mehrere zur Auswahl.
const SPARSAM = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"];
const GRUENDLICH = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const STIMMEN = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
const ZEITLIMIT_MS = 30_000; // pro Versuch
const GEDULD_MS = 45_000; // danach beginnt kein neuer Versuch
const RUNDEN = 3;

const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms));

const FEHLERTEXTE = {
  offline: "Keine Internetverbindung. Deine Lernliste funktioniert trotzdem.",
  limit: "Das kostenlose Limit ist gerade erreicht. Versuch es in einer Minute noch einmal. Klappt es dann nicht, geht es morgen Vormittag weiter.",
  schluessel: "Dein Schlüssel funktioniert nicht. Prüfe ihn in den Einstellungen.",
  ueberlastet: "Gemini ist gerade überlastet. Ich habe es mehrmals versucht. Probiere es in ein paar Minuten noch einmal.",
  antwort: "Die Antwort war unvollständig. Versuch es bitte noch einmal.",
};

export const WARTETEXT = "Gemini ist gerade stark ausgelastet. Ich versuche es weiter …";

export class GeminiFehler extends Error {
  constructor(art, code = "") {
    super(art);
    this.name = "GeminiFehler";
    this.art = art;
    this.code = code; // hilft bei der Fehlersuche
  }
}

export function fehlertext(fehler) {
  const text = FEHLERTEXTE[fehler?.art] ?? "Etwas ist schiefgelaufen. Versuch es bitte noch einmal.";
  return fehler?.art === "ueberlastet" && fehler.code ? `${text} (Fehler: ${fehler.code})` : text;
}

async function fehlerart(antwort) {
  if (antwort.status === 401 || antwort.status === 403) return "schluessel";
  if (antwort.status === 429) return "limit";
  if (antwort.status === 404) return "modell"; // gibt es nicht mehr, das nächste probieren
  if (antwort.status === 408 || antwort.status >= 500) return "ueberlastet";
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
    if (fehler?.name === "TimeoutError" || fehler?.name === "AbortError") throw new GeminiFehler("ueberlastet", "Zeit");
    throw new GeminiFehler(fehler instanceof SyntaxError ? "antwort" : "offline");
  }
  if (!antwort.ok) throw new GeminiFehler(await fehlerart(antwort), String(antwort.status));
  if (daten?.status !== "completed") throw new GeminiFehler("antwort");
  return daten;
}

function letzterInhalt(daten, typ) {
  const ausgabe = (daten.steps ?? []).filter((s) => s.type === "model_output").at(-1);
  return (ausgabe?.content ?? []).filter((c) => c.type === typ);
}

// Fragt die Modelle der Reihe nach. Überlastete bekommen nach einer Pause bis zu zwei weitere Versuche.
async function mitErsatz(modelle, frage, { pause = warte, beiWarten = () => {} }) {
  const beginn = Date.now();
  const zuSpaet = () => Date.now() - beginn > GEDULD_MS;
  let offen = modelle;
  let ueberlastet;
  let limit;
  for (let runde = 0; runde < RUNDEN && offen.length && !zuSpaet(); runde++) {
    if (runde) await pause(1500 * 2 ** (runde - 1) * (1 + Math.random() / 2));
    const nochmal = [];
    for (const model of offen) {
      if (zuSpaet()) break;
      try {
        return await frage(model);
      } catch (fehler) {
        if (fehler.art === "ueberlastet") {
          if (!ueberlastet) beiWarten();
          ueberlastet = fehler;
          nochmal.push(model);
        } else if (fehler.art === "limit") {
          limit = fehler;
        } else if (fehler.art !== "modell") {
          throw fehler;
        }
      }
    }
    offen = nochmal;
  }
  throw ueberlastet ?? limit ?? new GeminiFehler("antwort");
}

export function frageJson({ schluessel, eingabe, schema, gruendlich = false, fetchFn = fetch, ...warten }) {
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
  }, warten);
}

export function frageStimme({ schluessel, text, langsam = false, fetchFn = fetch, ...warten }) {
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
  }, warten);
}
