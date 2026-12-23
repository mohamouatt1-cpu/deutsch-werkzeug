// Bereich „Wörter“: suchen, erklären, anzeigen.
import { frageJson, fehlertext, GeminiFehler, WARTETEXT } from "./gemini.js";
import { ladeSchluessel, ladeCache, speichereCache } from "./speicher.js";
import { SCHEMA_WORT, auftragWort } from "./auftraege.js";
import { sprich } from "./stimme.js";
import { element } from "./element.js";

const HOECHSTLAENGE = 80;

export async function erklaere(wort, { schluessel = ladeSchluessel(), fetchFn = fetch, beiWarten } = {}) {
  const suche = wort.trim().replace(/\s+/g, " ");
  if (!suche || suche.length > HOECHSTLAENGE) throw new RangeError("Eingabe leer oder zu lang");
  const bekannt = ladeCache(suche);
  if (bekannt) return bekannt;
  const eintrag = await frageJson({ schluessel, eingabe: auftragWort(suche), schema: SCHEMA_WORT, fetchFn, beiWarten });
  if (!eintrag.gefunden) return eintrag;
  if (!eintrag.bedeutungen?.length) throw new GeminiFehler("antwort");
  eintrag.bedeutungen = eintrag.bedeutungen.slice(0, 3);
  speichereCache(suche, eintrag);
  return eintrag;
}

// Das DWDS findet Wendungen nur ohne Platzhalter: „in Kauf nehmen“ statt „etwas in Kauf nehmen“.
export const dwdsAdresse = (wort) =>
  `https://www.dwds.de/?q=${encodeURIComponent(wort.replace(/^((etwas|jemand(en|em)?|sich)\s+)+/i, ""))}`;

function zeile(titel, inhalt) {
  const text = Array.isArray(inhalt) ? inhalt.filter(Boolean).join(", ") : inhalt;
  return text ? [element("dt", { textContent: titel }), element("dd", { textContent: text })] : [];
}

function zeigeBedeutung(b, nummer, anzahl) {
  const beispiele = [["Alltag", b.beispiele?.alltag], ["Beruf", b.beispiele?.beruf], ["Schule", b.beispiele?.schule]]
    .flatMap(([titel, satz]) => zeile(titel, satz));
  const weitere = [
    ...zeile("Typische Verbindungen", b.verbindungen),
    ...zeile("Synonyme", b.synonyme),
    ...zeile("Gegenteile", b.gegenteile),
  ];
  const teil = element("section", { className: "bedeutung" });
  if (anzahl > 1) teil.append(element("h3", { textContent: `Bedeutung ${nummer}` }));
  teil.append(element("p", { className: "erklaerung", textContent: b.erklaerung }));
  if (b.sprachebene) teil.append(element("p", { className: "sprachebene", textContent: `Sprachebene: ${b.sprachebene}` }));
  if (beispiele.length) teil.append(element("h4", { textContent: "Beispiele" }), element("dl", {}, ...beispiele));
  if (weitere.length) teil.append(element("dl", {}, ...weitere));
  return teil;
}

function zeigeEintrag(eintrag, melde) {
  const artikel = /^(der|die|das)$/.test(eintrag.artikel) ? `${eintrag.artikel} ` : "";
  const name = `${artikel}${eintrag.wort}`;
  const anhoeren = element("button", { type: "button", className: "zweitrangig", textContent: "▶ Anhören" });
  anhoeren.addEventListener("click", async () => {
    anhoeren.disabled = true;
    melde("");
    try {
      await sprich(name);
    } catch (fehler) {
      if (fehler.name === "NotAllowedError") melde("Die Stimme ist bereit. Tippe noch einmal.");
      else melde(fehler.art ? fehlertext(fehler) : "Das Vorlesen hat nicht geklappt. Probiere die andere Stimme.", true);
    } finally {
      anhoeren.disabled = false;
    }
  });
  return element("article", {},
    element("h2", { textContent: name }),
    element("dl", { className: "angaben" },
      ...zeile("Wortart", eintrag.wortart),
      ...(artikel ? [] : zeile("Artikel", eintrag.artikel)),
      ...zeile("Plural", eintrag.plural),
      ...zeile("Betonung", eintrag.betonung),
      ...zeile("Lautschrift", eintrag.lautschrift && `[${eintrag.lautschrift.replace(/^[[/]|[\]/]$/g, "")}]`)),
    element("div", { className: "knopfreihe" }, anhoeren),
    ...eintrag.bedeutungen.map((b, i, alle) => zeigeBedeutung(b, i + 1, alle.length)),
    element("p", { className: "hinweis" }, "Von KI erstellt, kann Fehler enthalten. ",
      element("a", { href: dwdsAdresse(eintrag.wort), target: "_blank", rel: "noopener", textContent: "Im DWDS nachschlagen" })));
}

export function starteWoerter() {
  const feld = document.getElementById("wort");
  const knopf = document.getElementById("wort-suchen");
  const meldung = document.getElementById("wort-meldung");
  const ergebnis = document.getElementById("wort-ergebnis");
  const melde = (text, istFehler = false) => {
    meldung.textContent = text;
    meldung.classList.toggle("fehler", istFehler);
  };

  async function suche() {
    if (knopf.disabled) return;
    if (!feld.value.trim()) return melde("Gib zuerst ein Wort oder eine Wendung ein.", true);
    knopf.disabled = true;
    ergebnis.replaceChildren();
    melde("Ich suche eine Erklärung …");
    try {
      const eintrag = await erklaere(feld.value, { beiWarten: () => melde(WARTETEXT) });
      melde("");
      if (eintrag.gefunden) {
        ergebnis.append(zeigeEintrag(eintrag, melde));
      } else if (eintrag.vorschlag) {
        const vorschlag = element("button", { type: "button", className: "zweitrangig", textContent: `Meintest du „${eintrag.vorschlag}“?` });
        vorschlag.addEventListener("click", () => { feld.value = eintrag.vorschlag; suche(); });
        melde("Dieses Wort habe ich nicht gefunden.");
        ergebnis.append(vorschlag);
      } else {
        melde("Dieses Wort habe ich nicht gefunden. Prüfe bitte die Schreibweise.", true);
      }
    } catch (fehler) {
      melde(ladeSchluessel() ? fehlertext(fehler) : "Speichere zuerst deinen Schlüssel in den Einstellungen.", true);
    } finally {
      knopf.disabled = false;
    }
  }

  document.getElementById("wort-form").addEventListener("submit", (ereignis) => {
    ereignis.preventDefault();
    suche();
  });
}
