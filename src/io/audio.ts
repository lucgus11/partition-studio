import { Mp3Encoder } from '@breezystack/lamejs';

export function encodeWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const n = left.length;
  const buffer = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buffer);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 4, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 2, true); // stéréo
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 4, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    v.setInt16(o, toInt16(left[i]), true);
    v.setInt16(o + 2, toInt16(right[i]), true);
    o += 4;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

function toInt16(x: number): number {
  const c = Math.max(-1, Math.min(1, x));
  return c < 0 ? Math.round(c * 0x8000) : Math.round(c * 0x7fff);
}

export function encodeMp3(left: Float32Array, right: Float32Array, sampleRate: number, kbps = 192, onProgress?: (p: number) => void): Blob {
  const enc = new Mp3Encoder(2, sampleRate, kbps);
  const block = 1152 * 8;
  const parts: Uint8Array[] = [];
  const l16 = new Int16Array(block);
  const r16 = new Int16Array(block);
  for (let i = 0; i < left.length; i += block) {
    const len = Math.min(block, left.length - i);
    for (let k = 0; k < len; k++) {
      l16[k] = toInt16(left[i + k]);
      r16[k] = toInt16(right[i + k]);
    }
    const out = enc.encodeBuffer(l16.subarray(0, len), r16.subarray(0, len));
    if (out.length) parts.push(new Uint8Array(out));
    onProgress?.(i / left.length);
  }
  const tail = enc.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' });
}
