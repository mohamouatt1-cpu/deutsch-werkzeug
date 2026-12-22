import { test } from "node:test";
import assert from "node:assert/strict";
import { zuWav, istStill, istLeise, verstaerke, zuBase64 } from "../js/audio.js";

const sinus = (staerke, n = 16000) => Float32Array.from({ length: n }, (_, i) => staerke * Math.sin(i / 10));

test("zuWav schreibt gültigen Kopf", () => {
  const w = zuWav(new Float32Array(16000), 16000);
  const v = new DataView(w.buffer);
  const wort = (a) => new TextDecoder().decode(w.slice(a, a + 4));
  assert.equal(w.length, 44 + 32000);
  assert.deepEqual([wort(0), wort(8), wort(12), wort(36)], ["RIFF", "WAVE", "fmt ", "data"]);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 32000);
});

test("zuWav begrenzt zu laute Werte", () => {
  const v = new DataView(zuWav(Float32Array.of(2, -2), 16000).buffer);
  assert.equal(v.getInt16(44, true), 32767);
  assert.equal(v.getInt16(46, true), -32768);
});

test("istStill erkennt Stille", () => {
  assert.equal(istStill(new Float32Array(16000)), true);
  assert.equal(istStill(new Float32Array(0)), true);
  assert.equal(istStill(sinus(0.3)), false);
});

test("kurzer Satz mit langer Pause gilt nicht als still", () => {
  const s = new Float32Array(16000 * 30);
  s.set(sinus(0.1), 0);
  assert.equal(istStill(s), false);
});

test("zuBase64 verträgt lange Aufnahmen", () => {
  const w = zuWav(sinus(0.3, 16000 * 60), 16000);
  assert.deepEqual(new Uint8Array(Buffer.from(zuBase64(w), "base64")), w);
});

const spitze = (s) => s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

test("leise Stimme gilt als leise, aber nicht als still", () => {
  assert.equal(istStill(sinus(0.01)), false);
  assert.equal(istLeise(sinus(0.01)), true);
  assert.equal(istLeise(sinus(0.3)), false);
});

test("Grundrauschen gilt weiter als still", () => {
  assert.equal(istStill(sinus(0.003)), true);
});

test("verstaerke hebt leise Aufnahmen an, höchstens zwölffach", () => {
  assert.ok(Math.abs(spitze(verstaerke(sinus(0.1))) - 0.9) < 0.01);
  assert.ok(Math.abs(spitze(verstaerke(sinus(0.01))) - 0.12) < 0.01);
});

test("verstaerke lässt laute und leere Aufnahmen unverändert", () => {
  assert.ok(Math.abs(spitze(verstaerke(sinus(0.95))) - 0.95) < 0.01);
  assert.equal(verstaerke(new Float32Array(0)).length, 0);
  assert.equal(spitze(verstaerke(new Float32Array(10))), 0);
});

test("leiser Rohton vom Handy gilt nicht als leise, wenn das Verstärken reicht", () => {
  assert.equal(istLeise(sinus(0.03)), false);
  assert.equal(istLeise(sinus(0.02)), false);
});
