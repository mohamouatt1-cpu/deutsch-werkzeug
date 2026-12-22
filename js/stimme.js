// Vorlesen mit der Stimme des Geräts oder mit einer Gemini-Stimme.
import { frageStimme } from "./gemini.js";
import { ladeSchluessel, ladeStimme } from "./speicher.js";

const gemerkt = new Map(); // Gemini-Audio dieser Sitzung, spart das kleine Tageslimit
let spieler;

export function stoppeStimme() {
  globalThis.speechSynthesis?.cancel();
  spieler?.pause();
}

export function spiele(adresse) {
  stoppeStimme();
  spieler ??= new Audio();
  spieler.src = adresse;
  return spieler.play();
}

function sprichMitGeraet(text, langsam) {
  return new Promise((fertig, fehler) => {
    if (!globalThis.speechSynthesis) return fehler(new Error("keine Stimme"));
    const satz = new SpeechSynthesisUtterance(text);
    satz.lang = "de-DE";
    satz.voice = speechSynthesis.getVoices().find((s) => s.lang.replace("_", "-") === "de-DE") ?? null;
    satz.rate = langsam ? 0.7 : 1;
    satz.onend = fertig;
    satz.onerror = (e) => (["canceled", "interrupted"].includes(e.error) ? fertig() : fehler(new Error(e.error)));
    speechSynthesis.speak(satz);
  });
}

export async function sprich(text, { langsam = false } = {}) {
  stoppeStimme();
  if (ladeStimme() === "geraet") return sprichMitGeraet(text, langsam);
  const name = `${langsam}|${text}`;
  if (!gemerkt.has(name)) {
    gemerkt.set(name, await frageStimme({ schluessel: ladeSchluessel(), text, langsam }));
  }
  await spiele(`data:audio/wav;base64,${gemerkt.get(name)}`);
}
