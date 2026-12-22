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
const frage = (fetchFn) => frageJson({ schluessel: "TEST", eingabe: "Hallo", schema: SCHEMA, fetchFn });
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
  assert.deepEqual(aufrufe.map((x) => x.body.model), ["gemini-3.5-flash-lite", "gemini-3.8-flash"]);
});

test("gruendlich fragt zuerst das stärkere Modell", async () => {
  const { fetchFn, aufrufe } = falschesFetch(antwort(503, {}), erfolg('{"a":3}'));
  await frageJson({ schluessel: "TEST", eingabe: "x", schema: SCHEMA, gruendlich: true, fetchFn });
  assert.deepEqual(aufrufe.map((x) => x.body.model), ["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
});

test("Stimme weicht bei erreichtem Limit auf das zweite Stimmmodell aus", async () => {
  const audio = antwort(200, { status: "completed", steps: [{ type: "model_output", content: [{ type: "audio", data: "QQ==" }] }] });
  const { fetchFn, aufrufe } = falschesFetch(antwort(429, {}), audio);
  assert.equal(await frageStimme({ schluessel: "TEST", text: "Hallo", fetchFn }), "QQ==");
  assert.deepEqual(aufrufe.map((x) => x.body.model), ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]);
});

test("429 bei beiden Modellen ergibt art limit", async () => {
  const { fetchFn } = falschesFetch(antwort(429, {}), antwort(429, {}));
  await assert.rejects(frage(fetchFn), hatArt("limit"));
});

test("503 bei beiden Modellen ergibt art ueberlastet", async () => {
  const { fetchFn } = falschesFetch(antwort(503, {}), antwort(503, {}));
  await assert.rejects(frage(fetchFn), hatArt("ueberlastet"));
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
  const zeit = () => new DOMException("zu lange", "TimeoutError");
  const { fetchFn } = falschesFetch(zeit(), zeit());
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
