// Alles, was dauerhaft gespeichert wird, liegt nur in diesem Browser.
const SCHLUESSEL = "dw.schluessel";

export const ladeSchluessel = () => localStorage.getItem(SCHLUESSEL);
export const speichereSchluessel = (s) => localStorage.setItem(SCHLUESSEL, s.trim());
export const loescheSchluessel = () => localStorage.removeItem(SCHLUESSEL);
