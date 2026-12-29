// Prepara um DI enviado pelo dono para tocar no player do TONE3000:
// decodifica qualquer formato que o Chrome leia (wav, flac, mp3...; aiff não),
// reamostra para 48 kHz, mistura em mono, ajusta o nível e grava WAV 24 bits —
// a mesma especificação dos DIs do próprio site (library/inputs/README.md).

export const TAXA = 48000;

/**
 * O nível dos DIs do TONE3000, medido em 11/dez/2026 em cinco deles, pelo RMS
 * das amostras não silenciosas: Mayer, Metalcore, Jazz Hop e Brit a -27,8 ± 0,1
 * dBFS; o Hammer Lead a -30,9. Picos de -8 a -13 dBFS. Parecem igualados por RMS.
 */
export const RMS_TONE3000_DB = -27.8;

const db = (lin) => 20 * Math.log10(lin);
const lin = (dB) => 10 ** (dB / 20);

/** Pico absoluto, em dBFS. */
export function picoDb(x) {
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > p) p = a;
  }
  return db(p || 1e-12);
}

/** RMS só das amostras acima de -80 dBFS (o silêncio não puxa a média), em dBFS. */
export function rmsAtivoDb(x) {
  let soma = 0;
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i];
    if (Math.abs(a) > 1e-4) {
      soma += a * a;
      n++;
    }
  }
  return n ? db(Math.sqrt(soma / n)) : -Infinity;
}

/**
 * Quanto ganho (linear) aplicar ao DI antes de guardar.
 *
 * Esta é a decisão que muda o que você ouve: o NAM é não linear, então o
 * mesmo modelo com o DI 6 dB mais quente soa mais saturado. Opções:
 *   - "como gravado" (1): o drive real da sua interface — mas o 0 dBFS da sua
 *     interface não é o mesmo da interface de quem gravou os DIs do site;
 *   - igualar ao RMS dos DIs do site (RMS_TONE3000_DB): comparação justa com
 *     os DIs da lista, mesmo "quanto bate" no modelo;
 *   - igualar pelo pico, ou um meio-termo.
 * O teto de -0,3 dBFS contra clip é aplicado depois, fora daqui.
 *
 * @param {Float32Array} x  o DI em mono, 48 kHz, -1..1
 * @returns {number} ganho linear
 */
export function ganhoDoDI(x) {
  // Como gravado; o knob INPUT ajusta de ouvido. Troque aqui para igualar o nível.
  return 1;
}

/** Arquivo -> { wav: Uint8Array, duracao, picoDb, rmsDb, ganhoDb } */
export async function prepararDI(arquivo) {
  const ctx = new OfflineAudioContext(1, 1, TAXA);
  const buf = await ctx.decodeAudioData(await arquivo.arrayBuffer()); // já em 48 kHz

  const x = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < x.length; i++) x[i] += ch[i] / buf.numberOfChannels;
  }

  let g = ganhoDoDI(x);
  if (!(g > 0) || !Number.isFinite(g)) g = 1;
  const teto = lin(-0.3);
  const p = lin(picoDb(x));
  if (p * g > teto) g = teto / p;
  for (let i = 0; i < x.length; i++) x[i] *= g;

  return {
    wav: wav24(x, TAXA),
    duracao: x.length / TAXA,
    picoDb: picoDb(x),
    rmsDb: rmsAtivoDb(x),
    ganhoDb: db(g),
  };
}

/** WAV PCM 24 bits mono. */
function wav24(x, taxa) {
  const n = x.length;
  const dados = n * 3;
  const b = new Uint8Array(44 + dados);
  const v = new DataView(b.buffer);
  const txt = (o, s) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + dados, true);
  txt(8, 'WAVE');
  txt(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, taxa, true);
  v.setUint32(28, taxa * 3, true);
  v.setUint16(32, 3, true);
  v.setUint16(34, 24, true);
  txt(36, 'data');
  v.setUint32(40, dados, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    let s = Math.round(Math.max(-1, Math.min(1, x[i])) * 8388607);
    if (s < 0) s += 0x1000000;
    b[o++] = s & 0xff;
    b[o++] = (s >> 8) & 0xff;
    b[o++] = (s >> 16) & 0xff;
  }
  return b;
}
