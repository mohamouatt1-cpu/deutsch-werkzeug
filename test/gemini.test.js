import { test } from "node:test";
import assert from "node:assert/strict";
import { frageJson, frageStimme, fehlertext, GeminiFehler } from "../js/gemini.js";

const SCHEMA = { type: "object", properties: { a: { type: "integer" } }, required: ["a"] };

function antwort(status, body) {
  return new Response(JSON.stringify(body), { status });
}
function erfolg(text, extra = {}) {
  return antwort(200, {
    status: "completed",
    steps: [
      { type: "thought" },
      { type: "model_output", content: [{ type: "text", text }] },
    ],
    ...extra,
  });
}
// Liefert die vorgegebenen Antworten der Reihe nach und merkt sich alle Aufrufe.
function falschesFetch(...antworten) {
  const aufrufe = [];
  const fetchFn = async (url, init) => {
    aufrufe.push({ url: String(url), init, body: JSON.parse(init.body) });
    const naechste = antworten.shift();
    if (naechste instanceof Error) throw naechste;
    return naechste;
  };
  return { fetchFn, aufrufe };
}
const pause = async () => {}; // im Test nicht wirklich warten
const frage = (fetchFn, extra = {}) => frageJson({ schluessel: "TEST", eingabe: "Hallo", schema: SCHEMA, fetchFn, pause, ...extra });
const immer = (status, body = {}) => {
  const modelle = [];
  return { modelle, fetchFn: async (_url, init) => { modelle.push(JSON.parse(init.body).model); return antwort(status, body); } };
};
const LEICHT = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"];
const hatArt = (art) => (f) => f instanceof GeminiFehler && f.art === art;

test("sendet store:false und keinen Api-Revision-Header", async () => {
  const { fetchFn, aufrufe } = falschesFetch(erfolg('{"a":1}'));
  await frage(fetchFn);
  const { url, init, body } = aufrufe[0];
  assert.equal(body.store, false);
  assert.equal(body.model, "gemini-3.5-flash-lite");
  assert.deepEqual(body.response_format, { type: "text", mime_type: "application/json", schema: SCHEMA });
  assert.deepEqual(Object.keys(init.headers).sort(), ["Content-Type", "x-goog-api-key"]);
  assert.ok(!url.includes("TEST"));
});

test("liest JSON aus dem letzten model_output", async () => {
  const { fetchFn } = falschesFetch(erfolg('{"a":1}'));
  assert.deepEqual(await frage(fetchFn), { a: 1 });
});

test("429 beim ersten Modell nutzt das andere Modell", async () => {
  const { fetchFn, aufrufe } = falschesFetch(antwort(429, {}), erfolg('{"a":2}'));
  assert.deepEqual(await frage(fetchFn), { a: 2 });
  assert.deepEqual(aufrufe.map((x) => x.body.model), LEICHT.slice(0, 2));
});

test("gruendlich fragt zuerst das stärkere Modell", async () => {
  const { fetchFn, aufrufe } = falschesFetch(antwort(503, {}), erfolg('{"a":3}'));
  await frageJson({ schluessel: "TEST", eingabe: "x", schema: SCHEMA, gruendlich: true, fetchFn });
  assert.deepEqual(aufrufe.map((x) => x.body.model), ["gemini-3.8-flash", "gemini-3.6-flash"]);
});

test("Stimme weicht bei erreichtem Limit auf das zweite Stimmmodell aus", async () => {
  const audio = antwort(200, { status: "completed", steps: [{ type: "model_output", content: [{ type: "audio", data: "QQ==" }] }] });
  const { fetchFn, aufrufe } = falschesFetch(antwort(429, {}), audio);
  assert.equal(await frageStimme({ schluessel: "TEST", text: "Hallo", fetchFn }), "QQ==");
  assert.deepEqual(aufrufe.map((x) => x.body.model), ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);
});

test("429 bei allen Modellen ergibt art limit, ohne weitere Runden", async () => {
  const { fetchFn, modelle } = immer(429);
  await assert.rejects(frage(fetchFn), hatArt("limit"));
  assert.deepEqual(modelle, LEICHT);
});

test("503 bei allen Modellen wird in drei Runden versucht und nennt den Code", async () => {
  const { fetchFn, modelle } = immer(503);
  await assert.rejects(frage(fetchFn), (f) => hatArt("ueberlastet")(f) && /503/.test(fehlertext(f)));
  assert.deepEqual(modelle, [...LEICHT, ...LEICHT, ...LEICHT]);
});

test("klappt es in der zweiten Runde, kommt das Ergebnis an", async () => {
  const pausen = [];
  let gewartet = 0;
  const { fetchFn } = falschesFetch(...LEICHT.map(() => antwort(503, {})), erfolg('{"a":5}'));
  const ergebnis = await frage(fetchFn, { pause: async (ms) => pausen.push(ms), beiWarten: () => gewartet++ });
  assert.deepEqual(ergebnis, { a: 5 });
  assert.equal(pausen.length, 1);
  assert.ok(pausen[0] >= 1000 && pausen[0] <= 3000);
  assert.equal(gewartet, 1);
});

test("Modell am Limit wird in der nächsten Runde nicht mehr gefragt", async () => {
  const { fetchFn, aufrufe } = falschesFetch(antwort(503, {}), antwort(429, {}), antwort(429, {}), antwort(429, {}), erfolg('{"a":6}'));
  assert.deepEqual(await frage(fetchFn), { a: 6 });
  assert.equal(aufrufe.at(-1).body.model, LEICHT[0]);
});

test("überlastet und Limit gemischt ergibt art ueberlastet", async () => {
  const fetchFn = async (_u, init) => antwort(JSON.parse(init.body).model === LEICHT[0] ? 503 : 429, {});
  await assert.rejects(frage(fetchFn), hatArt("ueberlastet"));
});

test("nicht mehr vorhandenes Modell wird übersprungen", async () => {
  const { fetchFn } = falschesFetch(antwort(404, {}), erfolg('{"a":7}'));
  assert.deepEqual(await frage(fetchFn), { a: 7 });
});

test("nach 45 Sekunden beginnt kein neuer Versuch", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  let aufrufe = 0;
  const fetchFn = async () => { aufrufe++; t.mock.timers.tick(30_000); throw new DOMException("zu lange", "TimeoutError"); };
  await assert.rejects(frage(fetchFn), hatArt("ueberlastet"));
  assert.equal(aufrufe, 2);
});

test("403 ergibt art schluessel ohne zweiten Aufruf", async () => {
  const { fetchFn, aufrufe } = falschesFetch(antwort(403, {}));
  await assert.rejects(frage(fetchFn), hatArt("schluessel"));
  assert.equal(aufrufe.length, 1);
});

test("400 mit API key in der Meldung ergibt art schluessel", async () => {
  const { fetchFn } = falschesFetch(antwort(400, { error: { message: "API key not valid." } }));
  await assert.rejects(frage(fetchFn), hatArt("schluessel"));
});

test("fehlender Schlüssel fragt Gemini nicht", async () => {
  const { fetchFn, aufrufe } = falschesFetch();
  await assert.rejects(frageJson({ schluessel: null, eingabe: "x", schema: SCHEMA, fetchFn }), hatArt("schluessel"));
  assert.equal(aufrufe.length, 0);
});

test("fetch wirft TypeError ergibt art offline", async () => {
  const { fetchFn } = falschesFetch(new TypeError("Failed to fetch"));
  await assert.rejects(frage(fetchFn), hatArt("offline"));
});

test("Zeitüberschreitung ergibt art ueberlastet", async () => {
  const fetchFn = async () => { throw new DOMException("zu lange", "TimeoutError"); };
  await assert.rejects(frage(fetchFn), hatArt("ueberlastet"));
});

test("status incomplete oder kaputtes JSON ergibt art antwort", async () => {
  await assert.rejects(frage(falschesFetch(erfolg('{"a":1}', { status: "incomplete" })).fetchFn), hatArt("antwort"));
  await assert.rejects(frage(falschesFetch(erfolg('{"a":')).fetchFn), hatArt("antwort"));
  await assert.rejects(frage(falschesFetch(antwort(200, { status: "completed", steps: [] })).fetchFn), hatArt("antwort"));
});

test("frageStimme liefert Audio und nutzt langsamen Stil nur auf Wunsch", async () => {
  const audio = () => antwort(200, {
    status: "completed",
    steps: [{ type: "model_output", content: [{ type: "audio", data: "UklGRg==" }] }],
  });
  const { fetchFn, aufrufe } = falschesFetch(audio(), audio());
  assert.equal(await frageStimme({ schluessel: "TEST", text: "Hallo", fetchFn }), "UklGRg==");
  await frageStimme({ schluessel: "TEST", text: "Hallo", langsam: true, fetchFn });
  const teil = (i) => aufrufe[i].body.input[0].content[0];
  assert.equal(aufrufe[0].body.model, "gemini-3.8-flash-tts");
  assert.equal(aufrufe[0].body.store, false);
  assert.equal(teil(0).annotations, undefined);
  assert.equal(teil(1).annotations[0].style, "langsam und deutlich");
});

test("jede Fehlerart hat einen deutschen Text", () => {
  for (const art of ["offline", "limit", "schluessel", "ueberlastet", "antwort"]) {
    assert.ok(fehlertext(new GeminiFehler(art)).length > 20, art);
  }
  assert.ok(fehlertext(new Error("x")).length > 20);
});
