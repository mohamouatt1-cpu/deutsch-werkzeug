// Aufnahme über das Mikrofon und Umwandlung in WAV (mono, 16 kHz, 16 Bit).
// Browser nehmen meist WebM auf, das Gemini laut Dokumentation nicht annimmt.

const RATE = 16_000;
const HOECHSTDAUER_MS = 60_000;

export function zuWav(samples, rate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(bytes.buffer);
  const wort = (stelle, text) => bytes.set(new TextEncoder().encode(text), stelle);
  wort(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  wort(8, "WAVE");
  wort(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  wort(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    const w = Math.max(-1, Math.min(1, s));
    v.setInt16(44 + i * 2, w < 0 ? w * 32768 : w * 32767, true);
  });
  return bytes;
}

// Prüft Stücke von 0,1 s: Ein kurzer Satz mit langer Pause ist nicht still.
export function istStill(samples) {
  const stueck = RATE / 10;
  for (let start = 0; start < samples.length; start += stueck) {
    const teil = samples.subarray(start, start + stueck);
    const wert = Math.sqrt(teil.reduce((summe, s) => summe + s * s, 0) / teil.length);
    if (wert >= 0.01) return false;
  }
  return true;
}

export function zuBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

async function zuSamples(blob) {
  // Ein OfflineAudioContext rechnet beim Dekodieren gleich auf 16 kHz um.
  const kontext = new OfflineAudioContext(1, 1, RATE);
  const puffer = await kontext.decodeAudioData(await blob.arrayBuffer());
  const mono = new Float32Array(puffer.length);
  for (let k = 0; k < puffer.numberOfChannels; k++) {
    puffer.getChannelData(k).forEach((s, i) => { mono[i] += s / puffer.numberOfChannels; });
  }
  return mono;
}

// Startet die Aufnahme. `ende` liefert das Ergebnis nach stopp() oder nach 60 Sekunden.
export async function starteAufnahme() {
  const strom = await navigator.mediaDevices.getUserMedia({ audio: true });
  const spurenAus = () => strom.getTracks().forEach((spur) => spur.stop());
  try {
    const rekorder = new MediaRecorder(strom);
    const teile = [];
    rekorder.ondataavailable = (e) => { if (e.data.size) teile.push(e.data); };
    const gestoppt = new Promise((fertig) => { rekorder.onstop = fertig; });
    rekorder.start();
    const stopp = () => { if (rekorder.state !== "inactive") rekorder.stop(); };
    const uhr = setTimeout(stopp, HOECHSTDAUER_MS);
    const ende = gestoppt.then(async () => {
      clearTimeout(uhr);
      spurenAus();
      const samples = teile.length ? await zuSamples(new Blob(teile, { type: rekorder.mimeType })) : new Float32Array(0);
      const wav = zuWav(samples, RATE);
      return {
        url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })),
        wavBase64: zuBase64(wav),
        still: istStill(samples),
      };
    });
    return { stopp, ende };
  } catch (fehler) {
    spurenAus();
    throw fehler;
  }
}
