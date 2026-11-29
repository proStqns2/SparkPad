// ─────────────────────────────────────────────────────────────────────────────
// packages/ai/src/audio.js — a RIFF header for headerless PCM.
//
// The TTS provider returns raw little-endian PCM. Browsers cannot play that, so
// it has to be wrapped in a WAV container first. Kept here rather than inline in
// a route: two copies of a 44-byte header is exactly the kind of duplication
// that silently produces an unplayable file on one surface only.
// ─────────────────────────────────────────────────────────────────────────────

export function wrapWav(pcm, sampleRate = 24_000, channels = 1, bitDepth = 16) {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // format = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);

  return Buffer.concat([header, data]);
}

export default { wrapWav };
