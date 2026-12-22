// Aussprache-Tipps und der Baustein zum Anhören, Aufnehmen und Vergleichen.
import { frageJson, fehlertext } from "./gemini.js";
import { ladeSchluessel } from "./speicher.js";
import { SCHEMA_TIPPS, auftragTipps } from "./auftraege.js";
import { starteAufnahme } from "./audio.js";
import { sprich, spiele, stoppeStimme } from "./stimme.js";

const NICHT_VERSTANDEN = "Ich habe dich nicht gut verstanden. Nimm den Satz bitte noch einmal auf.";

export async function holeTipps({ text, wavBase64, still, schluessel = ladeSchluessel(), fetchFn = fetch }) {
  if (still) return { verstanden: false, tipps: [] };
  const ergebnis = await frageJson({
    schluessel,
    gruendlich: true,
    eingabe: [
      { type: "text", text: auftragTipps(text) },
      { type: "audio", data: wavBase64, mime_type: "audio/wav" },
    ],
    schema: SCHEMA_TIPPS,
    fetchFn,
  });
  if (!ergebnis.verstanden) return { verstanden: false, tipps: [] };
  return { verstanden: true, tipps: (ergebnis.tipps ?? []).slice(0, 2) };
}

function mikrofonText(fehler) {
  if (fehler.name === "NotAllowedError") return "Das Mikrofon ist gesperrt. Tippe neben der Adresse auf das Symbol und erlaube das Mikrofon.";
  if (fehler.name === "NotFoundError") return "Ich finde kein Mikrofon an diesem Gerät.";
  return "Die Aufnahme hat nicht geklappt. Versuch es bitte noch einmal.";
}

function element(name, eigenschaften = {}, ...kinder) {
  const e = Object.assign(document.createElement(name), eigenschaften);
  e.append(...kinder);
  return e;
}

export function aufnahmeBaustein(text) {
  const knopf = (beschriftung) => element("button", { type: "button", className: "zweitrangig", textContent: beschriftung });
  const anhoeren = knopf("▶ Anhören");
  const langsam = knopf("🐢 Langsam");
  const aufnehmen = knopf("● Aufnehmen");
  const eigene = knopf("▶ Meine Aufnahme");
  const tippsHolen = knopf("Tipps holen");
  const meldung = element("p", { className: "baustein-meldung" });
  meldung.setAttribute("role", "status");
  const liste = element("ul", { className: "tipps" });
  eigene.hidden = tippsHolen.hidden = true;

  let laufend = null;
  let aufnahme = null;
  const melde = (t, istFehler = false) => {
    meldung.textContent = t;
    meldung.classList.toggle("fehler", istFehler);
  };

  async function vorlesen(knopfElement, optionen) {
    knopfElement.disabled = true;
    melde("");
    try {
      await sprich(text, optionen);
    } catch (fehler) {
      if (fehler.name === "NotAllowedError") melde("Die Stimme ist bereit. Tippe noch einmal.");
      else melde(fehler.art ? fehlertext(fehler) : "Das Vorlesen hat nicht geklappt. Probiere die andere Stimme.", true);
    } finally {
      knopfElement.disabled = false;
    }
  }
  anhoeren.addEventListener("click", () => vorlesen(anhoeren, {}));
  langsam.addEventListener("click", () => vorlesen(langsam, { langsam: true }));

  aufnehmen.addEventListener("click", async () => {
    if (laufend) return laufend.stopp();
    stoppeStimme();
    aufnehmen.disabled = true;
    liste.replaceChildren();
    try {
      laufend = await starteAufnahme();
      aufnehmen.disabled = false;
      aufnehmen.textContent = "■ Stopp";
      aufnehmen.classList.add("nimmt-auf");
      anhoeren.disabled = langsam.disabled = true;
      eigene.hidden = tippsHolen.hidden = true;
      melde("Ich höre zu. Sprich jetzt und tippe dann auf „Stopp“.");
      const neu = await laufend.ende;
      if (aufnahme) URL.revokeObjectURL(aufnahme.url);
      aufnahme = neu;
      eigene.hidden = false;
      tippsHolen.hidden = neu.still;
      melde(neu.still ? NICHT_VERSTANDEN : "Vergleiche dich zuerst selbst mit dem Vorbild. Hol dir dann Tipps.", neu.still);
    } catch (fehler) {
      melde(mikrofonText(fehler), true);
    } finally {
      laufend = null;
      aufnehmen.textContent = aufnahme ? "● Noch einmal" : "● Aufnehmen";
      aufnehmen.classList.remove("nimmt-auf");
      aufnehmen.disabled = anhoeren.disabled = langsam.disabled = false;
    }
  });

  eigene.addEventListener("click", () => spiele(aufnahme.url).catch(() => melde("Das Abspielen hat nicht geklappt.", true)));

  tippsHolen.addEventListener("click", async () => {
    const gefragt = aufnahme;
    tippsHolen.disabled = true;
    liste.replaceChildren();
    melde("Gemini hört sich deine Aufnahme an …");
    try {
      const { verstanden, tipps } = await holeTipps({ text, ...gefragt });
      if (gefragt !== aufnahme || laufend) return; // inzwischen neu aufgenommen
      if (!verstanden) return melde(NICHT_VERSTANDEN, true);
      melde(tipps.length ? "Darauf kannst du achten:" : "Das klang gut.");
      liste.replaceChildren(...tipps.map((t) => element("li", {}, element("strong", { textContent: t.stelle }), ` – ${t.tipp}`)));
    } catch (fehler) {
      if (gefragt === aufnahme && !laufend) melde(fehlertext(fehler), true);
    } finally {
      tippsHolen.disabled = false;
    }
  });

  return element("div", { className: "baustein" },
    element("p", { className: "uebungssatz", textContent: text }),
    element("div", { className: "knopfreihe" }, anhoeren, langsam, aufnehmen),
    element("div", { className: "knopfreihe" }, eigene, tippsHolen),
    meldung, liste);
}
