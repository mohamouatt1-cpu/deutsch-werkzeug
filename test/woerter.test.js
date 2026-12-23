import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { erklaere, dwdsAdresse } from "../js/woerter.js";
import { auftragWort } from "../js/auftraege.js";
import { ladeCache, speichereCache } from "../js/speicher.js";

let daten;
beforeEach(() => {
  daten = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k) => daten.get(k) ?? null,
    setItem: (k, v) => daten.set(k, String(v)),
    removeItem: (k) => daten.delete(k),
  } });
});

const EINTRAG = {
  gefunden: true, vorschlag: "", wort: "Rückstellung", wortart: "Nomen", artikel: "die", plural: "Rückstellungen",
  betonung: "RÜCKstellung", lautschrift: "ˈʁʏkˌʃtɛlʊŋ",
  bedeutungen: [{ erklaerung: "Geld, das eine Firma für später zurücklegt.", sprachebene: "fachsprachlich",
    beispiele: { alltag: "", beruf: "Wir bilden Rückstellungen.", schule: "" },
    synonyme: [], gegenteile: [], verbindungen: ["Rückstellungen bilden"] }],
};
function gemini(ergebnis) {
  const aufrufe = [];
  const fetchFn = async (_url, init) => {
    aufrufe.push(JSON.parse(init.body));
    return new Response(JSON.stringify({
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(ergebnis) }] }],
    }));
  };
  return { fetchFn, aufrufe };
}
const suche = (wort, fetchFn) => erklaere(wort, { schluessel: "TEST", fetchFn });

test("zweite Suche kommt aus dem Cache", async () => {
  const { fetchFn, aufrufe } = gemini(EINTRAG);
  assert.deepEqual(await suche(" Rückstellung ", fetchFn), EINTRAG);
  assert.deepEqual(await suche("Rückstellung", fetchFn), EINTRAG);
  assert.equal(aufrufe.length, 1);
  assert.equal(aufrufe[0].model, "gemini-3.5-flash-lite");
});

test("Cache unterscheidet Groß- und Kleinschreibung", () => {
  speichereCache("Essen", EINTRAG);
  assert.equal(ladeCache("essen"), null);
});

test("leere und zu lange Eingabe fragt Gemini nicht", async () => {
  const { fetchFn, aufrufe } = gemini(EINTRAG);
  await assert.rejects(suche("   ", fetchFn), RangeError);
  await assert.rejects(suche("x".repeat(81), fetchFn), RangeError);
  assert.equal(aufrufe.length, 0);
});

test("nicht gefunden liefert Vorschlag und wird nicht gespeichert", async () => {
  const { fetchFn, aufrufe } = gemini({ ...EINTRAG, gefunden: false, vorschlag: "Rückstellung", wort: "", bedeutungen: [] });
  const ergebnis = await suche("Rükstellung", fetchFn);
  assert.equal(ergebnis.gefunden, false);
  assert.equal(ergebnis.vorschlag, "Rückstellung");
  await suche("Rükstellung", fetchFn);
  assert.equal(aufrufe.length, 2);
});

test("gefunden ohne Bedeutung ist ein Fehler und wird nicht gespeichert", async () => {
  const { fetchFn } = gemini({ ...EINTRAG, bedeutungen: [] });
  await assert.rejects(suche("Rückstellung", fetchFn), { art: "antwort" });
  assert.equal(ladeCache("Rückstellung"), null);
});

test("höchstens drei Bedeutungen", async () => {
  const { fetchFn } = gemini({ ...EINTRAG, bedeutungen: Array(5).fill(EINTRAG.bedeutungen[0]) });
  assert.equal((await suche("Zug", fetchFn)).bedeutungen.length, 3);
});

test("der 201. Eintrag verdrängt den ältesten", () => {
  for (let i = 1; i <= 201; i++) speichereCache(`Wort${i}`, EINTRAG);
  assert.equal(ladeCache("Wort1"), null);
  assert.deepEqual(ladeCache("Wort2"), EINTRAG);
  assert.deepEqual(ladeCache("Wort201"), EINTRAG);
});

test("beschädigter oder voller Speicher verhindert keine Erklärung", async () => {
  daten.set("dw.cache", "{kaputt");
  assert.equal(ladeCache("Rückstellung"), null);
  localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  assert.deepEqual(await suche("Rückstellung", gemini(EINTRAG).fetchFn), EINTRAG);
});

test("Auftrag verbietet Übersetzungen und enthält das Wort", () => {
  assert.match(auftragWort("ausschlaggebend"), /keine Übersetzung/i);
  assert.match(auftragWort("ausschlaggebend"), /ausschlaggebend/);
});

test("DWDS-Suche findet Wörter und Wendungen", () => {
  assert.equal(dwdsAdresse("Rückstellung"), "https://www.dwds.de/?q=R%C3%BCckstellung");
  assert.equal(dwdsAdresse("etwas in Kauf nehmen"), "https://www.dwds.de/?q=in%20Kauf%20nehmen");
  assert.equal(dwdsAdresse("jemandem etwas beibringen"), "https://www.dwds.de/?q=beibringen");
  assert.equal(dwdsAdresse("etwas"), "https://www.dwds.de/?q=etwas");
});
