import { frageJson, fehlertext } from "./gemini.js";
import { ladeSchluessel, speichereSchluessel, loescheSchluessel, ladeStimme, speichereStimme } from "./speicher.js";
import { aufnahmeBaustein } from "./tipps.js";
import { starteWoerter } from "./woerter.js";
import { stoppeStimme } from "./stimme.js";

// Vorläufige Testseite (Aufgabe 2 im Bauplan)
const TESTSAETZE = [
  "Die Rechnung muss bis Freitag bezahlt werden.",
  "Könntest du mir kurz helfen? Ich komme hier nicht weiter.",
  "Die Auszubildenden besprechen den Ablauf mit der Ausbilderin.",
];

const feld = (id) => document.getElementById(id);

function melde(text, istFehler = false) {
  feld("meldung").textContent = text;
  feld("meldung").classList.toggle("fehler", istFehler);
}

function zeigeStatus() {
  const vorhanden = Boolean(ladeSchluessel());
  feld("schluessel-status").textContent = vorhanden
    ? "Auf diesem Gerät ist ein Schlüssel gespeichert."
    : "Auf diesem Gerät ist noch kein Schlüssel gespeichert.";
  feld("testen").disabled = !vorhanden;
  feld("loeschen").disabled = !vorhanden;
}

feld("schluessel-form").addEventListener("submit", (ereignis) => {
  ereignis.preventDefault();
  const eingabe = feld("schluessel").value.trim();
  if (!eingabe) return melde("Füge zuerst deinen Schlüssel ein.", true);
  speichereSchluessel(eingabe);
  feld("schluessel").value = "";
  zeigeStatus();
  melde("Gespeichert. Teste jetzt die Verbindung.");
});

feld("loeschen").addEventListener("click", () => {
  loescheSchluessel();
  zeigeStatus();
  melde("Der Schlüssel wurde von diesem Gerät gelöscht.");
});

feld("testen").addEventListener("click", async () => {
  feld("testen").disabled = true;
  melde("Verbindung wird getestet …");
  try {
    await frageJson({
      schluessel: ladeSchluessel(),
      eingabe: "Antworte mit bereit = true.",
      schema: { type: "object", properties: { bereit: { type: "boolean" } }, required: ["bereit"] },
    });
    melde("Verbunden. Alles funktioniert.");
  } catch (fehler) {
    melde(fehlertext(fehler), true);
  } finally {
    zeigeStatus();
  }
});

zeigeStatus();

document.getElementById("saetze").append(...TESTSAETZE.map(aufnahmeBaustein));
for (const wahl of document.querySelectorAll('input[name="stimme"]')) {
  wahl.checked = wahl.value === ladeStimme();
  wahl.addEventListener("change", () => speichereStimme(wahl.value));
}

// Navigation über die Adresse (#woerter), damit „Zurück“ am Handy funktioniert.
const BEREICHE = ["woerter", "aussprache", "einstellungen"];
function zeigeBereich() {
  const gewuenscht = location.hash.slice(1);
  const start = ladeSchluessel() ? "woerter" : "einstellungen";
  const aktiv = BEREICHE.includes(gewuenscht) ? gewuenscht : start;
  stoppeStimme();
  for (const name of BEREICHE) {
    feld(`bereich-${name}`).hidden = name !== aktiv;
    const link = document.querySelector(`nav a[href="#${name}"]`);
    if (name === aktiv) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  scrollTo(0, 0);
}
addEventListener("hashchange", zeigeBereich);
starteWoerter();
zeigeBereich();
