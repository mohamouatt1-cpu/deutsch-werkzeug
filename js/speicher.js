// Alles, was dauerhaft gespeichert wird, liegt nur in diesem Browser.
const SCHLUESSEL = "dw.schluessel";

export const ladeSchluessel = () => localStorage.getItem(SCHLUESSEL);
export const speichereSchluessel = (s) => localStorage.setItem(SCHLUESSEL, s.trim());
export const loescheSchluessel = () => localStorage.removeItem(SCHLUESSEL);

// "geraet" (unbegrenzt) oder "gemini" (wenige Male pro Tag kostenlos)
const STIMME = "dw.stimme";
export const ladeStimme = () => (localStorage.getItem(STIMME) === "gemini" ? "gemini" : "geraet");
export const speichereStimme = (s) => localStorage.setItem(STIMME, s);

// Die letzten 200 Erklärungen als [Suche, Eintrag], die neueste zuletzt. Spart Anfragen.
const CACHE = "dw.cache";
const CACHE_GROESSE = 200;

function ladeAlle() {
  try {
    const alle = JSON.parse(localStorage.getItem(CACHE));
    return Array.isArray(alle) ? alle : [];
  } catch {
    return [];
  }
}
export const ladeCache = (suche) => ladeAlle().find(([s]) => s === suche)?.[1] ?? null;
export function speichereCache(suche, eintrag) {
  const alle = [...ladeAlle().filter(([s]) => s !== suche), [suche, eintrag]].slice(-CACHE_GROESSE);
  try {
    localStorage.setItem(CACHE, JSON.stringify(alle));
  } catch {
    // Speicher voll: Die Erklärung wird trotzdem angezeigt, nur nicht gemerkt.
  }
}
