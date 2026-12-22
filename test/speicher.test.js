import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ladeSchluessel, speichereSchluessel, loescheSchluessel } from "../js/speicher.js";

beforeEach(() => {
  const daten = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k) => daten.get(k) ?? null,
    setItem: (k, v) => daten.set(k, String(v)),
    removeItem: (k) => daten.delete(k),
  } });
});

test("Schlüssel wird ohne Leerzeichen gespeichert und gelöscht", () => {
  assert.equal(ladeSchluessel(), null);
  speichereSchluessel("  TEST-SCHLUESSEL \n");
  assert.equal(ladeSchluessel(), "TEST-SCHLUESSEL");
  loescheSchluessel();
  assert.equal(ladeSchluessel(), null);
});
