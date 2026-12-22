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

// Lautestes Stück von 0,1 s: Ein kurzer Satz mit langer Pause ist nicht still.
function lautstaerke(samples) {
  const stueck = RATE / 10;
  let lauteste = 0;
  for (let start = 0; start < samples.length; start += stueck) {
    const teil = samples.subarray(start, start + stueck);
    lauteste = Math.max(lauteste, Math.sqrt(teil.reduce((summe, s) => summe + s * s, 0) / teil.length));
  }
  return lauteste;
}
export const istStill = (samples) => lautstaerke(samples) < 0.004;
// Zählt erst nach dem Verstärken: Viele Handys liefern einen leisen Rohton, der danach gut hörbar ist.
export const istLeise = (samples) => lautstaerke(verstaerke(samples)) < 0.1;

// Hebt leise Aufnahmen an, zum Beispiel wenn der Laptop weit weg steht.
export function verstaerke(samples) {
  const spitze = samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
  const faktor = spitze ? Math.min(12, Math.max(1, 0.9 / spitze)) : 1;
  return samples.map((s) => s * faktor);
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

// Meldet beim Aufnehmen laufend die Lautstärke (0 bis 1).
function messePegel(strom, beiPegel) {
  const kontext = new AudioContext();
  const messer = kontext.createAnalyser();
  kontext.createMediaStreamSource(strom).connect(messer);
  const werte = new Float32Array(messer.fftSize);
  const uhr = setInterval(() => {
    messer.getFloatTimeDomainData(werte);
    const wert = Math.sqrt(werte.reduce((summe, s) => summe + s * s, 0) / werte.length);
    beiPegel(Math.min(1, Math.sqrt(wert) * 2));
  }, 80);
  return () => { clearInterval(uhr); kontext.close(); };
}

// Startet die Aufnahme. `ende` liefert das Ergebnis nach stopp() oder nach 60 Sekunden.
export async function starteAufnahme({ beiPegel } = {}) {
  const strom = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, autoGainControl: true, noiseSuppression: true, echoCancellation: false },
  });
  let pegelAus = () => {};
  const spurenAus = () => { pegelAus(); strom.getTracks().forEach((spur) => spur.stop()); };
  try {
    const rekorder = new MediaRecorder(strom);
    const teile = [];
    rekorder.ondataavailable = (e) => { if (e.data.size) teile.push(e.data); };
    const gestoppt = new Promise((fertig) => { rekorder.onstop = fertig; });
    rekorder.start();
    if (beiPegel) pegelAus = messePegel(strom, beiPegel);
    const stopp = () => { if (rekorder.state !== "inactive") rekorder.stop(); };
    const uhr = setTimeout(stopp, HOECHSTDAUER_MS);
    const ende = gestoppt.then(async () => {
      clearTimeout(uhr);
      spurenAus();
      const samples = teile.length ? await zuSamples(new Blob(teile, { type: rekorder.mimeType })) : new Float32Array(0);
      const wav = zuWav(verstaerke(samples), RATE);
      return {
        url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })),
        wavBase64: zuBase64(wav),
        still: istStill(samples),
        leise: istLeise(samples),
      };
    });
    return { stopp, ende };
  } catch (fehler) {
    spurenAus();
    throw fehler;
  }
}
