// Alles, was dauerhaft gespeichert wird, liegt nur in diesem Browser.
const SCHLUESSEL = "dw.schluessel";

export const ladeSchluessel = () => localStorage.getItem(SCHLUESSEL);
export const speichereSchluessel = (s) => localStorage.setItem(SCHLUESSEL, s.trim());
export const loescheSchluessel = () => localStorage.removeItem(SCHLUESSEL);

// "geraet" (unbegrenzt) oder "gemini" (wenige Male pro Tag kostenlos)
const STIMME = "dw.stimme";
export const ladeStimme = () => (localStorage.getItem(STIMME) === "gemini" ? "gemini" : "geraet");
export const speichereStimme = (s) => localStorage.setItem(STIMME, s);
