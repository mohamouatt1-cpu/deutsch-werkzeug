import { test } from "node:test";
import assert from "node:assert/strict";
import { holeTipps } from "../js/tipps.js";

const TIPP = (n) => ({ stelle: "Rechnung", tipp: `Tipp ${n}` });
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
const hole = (fetchFn, still = false) =>
  holeTipps({ text: "Die Rechnung.", wavBase64: "QUJD", still, schluessel: "TEST", fetchFn });

test("stille Aufnahme fragt Gemini nicht", async () => {
  const { fetchFn, aufrufe } = gemini({});
  assert.deepEqual(await hole(fetchFn, true), { verstanden: false, tipps: [] });
  assert.equal(aufrufe.length, 0);
});

test("nicht verstanden liefert nie Tipps", async () => {
  const { fetchFn } = gemini({ gehoert: "", verstanden: false, tipps: [TIPP(1)] });
  assert.deepEqual(await hole(fetchFn), { verstanden: false, tipps: [] });
});

test("drei gelieferte Tipps werden auf zwei gekürzt", async () => {
  const { fetchFn } = gemini({ gehoert: "Die Rechnung", verstanden: true, tipps: [TIPP(1), TIPP(2), TIPP(3)] });
  assert.deepEqual(await hole(fetchFn), { verstanden: true, tipps: [TIPP(1), TIPP(2)] });
});

test("sendet Text und WAV an das stärkere Modell", async () => {
  const { fetchFn, aufrufe } = gemini({ gehoert: "x", verstanden: true, tipps: [] });
  await hole(fetchFn);
  assert.equal(aufrufe[0].model, "gemini-3.8-flash");
  assert.match(aufrufe[0].input[0].text, /Die Rechnung\./);
  assert.deepEqual(aufrufe[0].input[1], { type: "audio", data: "QUJD", mime_type: "audio/wav" });
});
