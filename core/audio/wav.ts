/** Minimal 16-bit PCM WAV reader/writer (enough for SAPI output and our mixer). */

export interface AudioData {
  sampleRate: number;
  channels: number;
  /** interleaved float samples, -1..1 */
  samples: Float32Array;
}

export function readWav(buf: Buffer): AudioData {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file');
  }
  let offset = 12;
  let fmt: { audioFormat: number; channels: number; sampleRate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = buf.subarray(offset + 8, offset + 8 + size);
    if (id === 'fmt ') {
      fmt = {
        audioFormat: body.readUInt16LE(0),
        channels: body.readUInt16LE(2),
        sampleRate: body.readUInt32LE(4),
        bits: body.readUInt16LE(14),
      };
    } else if (id === 'data') {
      data = body;
    }
    offset += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('Malformed WAV: missing fmt/data chunk');
  if (fmt.audioFormat !== 1) throw new Error(`Unsupported WAV encoding (format ${fmt.audioFormat})`);
  const bytesPerSample = fmt.bits / 8;
  const frames = Math.floor(data.length / (bytesPerSample * fmt.channels));
  const samples = new Float32Array(frames * fmt.channels);
  for (let i = 0; i < frames * fmt.channels; i++) {
    const o = i * bytesPerSample;
    let v = 0;
    if (fmt.bits === 16) v = data.readInt16LE(o) / 32768;
    else if (fmt.bits === 8) v = (data.readUInt8(o) - 128) / 128;
    else if (fmt.bits === 24) {
      const lo = data.readUInt16LE(o);
      const hi = data.readInt8(o + 2);
      v = ((hi << 16) | lo) / 8388608;
    } else if (fmt.bits === 32) v = data.readInt32LE(o) / 2147483648;
    samples[i] = v;
  }
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, samples };
}

export function writeWav(data: AudioData): Buffer {
  const { sampleRate, channels, samples } = data;
  const bytes = samples.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

export function toMono(data: AudioData): Float32Array {
  if (data.channels === 1) return data.samples;
  const frames = data.samples.length / data.channels;
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < data.channels; c++) sum += data.samples[i * data.channels + c];
    out[i] = sum / data.channels;
  }
  return out;
}

export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples;
  const ratio = to / from;
  const outLen = Math.floor(samples.length * ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const src = i / ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const f = src - i0;
    out[i] = samples[i0] * (1 - f) + samples[i1] * f;
  }
  return out;
}

/** RMS envelope at a given frame rate. */
export function envelope(samples: Float32Array, sampleRate: number, fps: number, maxFrames = 10_000): number[] {
  const hop = sampleRate / fps;
  const frames = Math.min(maxFrames, Math.ceil(samples.length / hop));
  const out: number[] = [];
  for (let i = 0; i < frames; i++) {
    const start = Math.floor(i * hop);
    const end = Math.min(samples.length, Math.floor((i + 1) * hop));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j] * samples[j];
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    // perceptual lift so quiet syllables still move the mouth
    out.push(Math.min(1, Math.pow(rms * 5.2, 0.65)));
  }
  return out;
}
