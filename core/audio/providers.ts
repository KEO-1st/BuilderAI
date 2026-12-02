import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readWav, toMono, type AudioData } from './wav';
import { synthesizeLine, listVoices, pickVoice } from './tts';

const exec = promisify(execFile);

/**
 * Provider-independent narration.
 *
 * - `piper`      offline neural TTS (free, local, installs as a Python package)
 * - `sapi`       Windows built-in voices (always available fallback)
 * - `manual`     user-supplied audio per line, trimmed and measured
 * - `elevenlabs` optional paid API key; only used when the user configures one
 *
 * The pipeline asks for one provider and gets back measured WAV audio per line,
 * so scene timing and lip sync work the same way regardless of the source.
 */

export type NarrationProviderId = 'piper' | 'sapi' | 'manual' | 'elevenlabs';

export interface NarrationProviderInfo {
  id: NarrationProviderId;
  label: string;
  available: boolean;
  detail: string;
  voices: Array<{ id: string; label: string; note?: string }>;
  requiresKey?: boolean;
}

export interface NarrationRequest {
  text: string;
  outWav: string;
  voice?: string;
  /** speaking rate multiplier for providers that support it (1 = normal) */
  rate?: number;
  apiKey?: string;
  /** manual provider: audio file supplied by the user for this line */
  manualFile?: string;
}

/**
 * Models love curly quotes and em dashes; several offline TTS engines fail on
 * them (Piper exits with an empty wave). Normalise before speaking so a valid
 * script line can never silently lose its voiceover.
 */
export function normalizeSpeech(text: string): string {
  return text
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface NarrationProvider {
  info(): Promise<NarrationProviderInfo>;
  speak(req: NarrationRequest): Promise<AudioData>;
}

export function voicesDir(dataDir: string): string {
  if (process.env.BUILDERAI_VOICES) return process.env.BUILDERAI_VOICES;
  // Voice models are a machine-level asset, not project data: share one folder
  // between the app and the headless CLI on this PC.
  if (os.platform() === 'win32' && process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'builderai', 'voices');
  }
  return path.join(dataDir, 'voices');
}

function piperVoices(dir: string): Array<{ id: string; label: string; note?: string }> {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.onnx'))
    .map((f) => {
      const id = f.replace(/\.onnx$/, '');
      const name = id.replace(/^en_/, '').replace(/-/g, ' ');
      return { id, label: name, note: 'offline neural' };
    });
}

export class PiperProvider implements NarrationProvider {
  constructor(private dataDir: string) {}

  async info(): Promise<NarrationProviderInfo> {
    const dir = voicesDir(this.dataDir);
    const voices = piperVoices(dir);
    let pythonOk = false;
    let detail = 'Piper is not installed';
    try {
      await exec('python', ['-c', 'import piper'], { timeout: 15_000 });
      pythonOk = true;
      detail = voices.length ? `${voices.length} offline voice(s) installed` : 'Piper installed, no voice model downloaded';
    } catch {
      detail = 'Install with: python -m pip install piper-tts, then add a voice model';
    }
    return {
      id: 'piper',
      label: 'Piper (offline neural)',
      available: pythonOk && voices.length > 0,
      detail,
      voices,
    };
  }

  async speak(req: NarrationRequest): Promise<AudioData> {
    const dir = voicesDir(this.dataDir);
    const voices = piperVoices(dir);
    if (!voices.length) throw new Error('No Piper voice installed');
    const voice = voices.find((v) => v.id === req.voice) ?? voices[0];
    const model = path.join(dir, `${voice.id}.onnx`);
    fs.mkdirSync(path.dirname(req.outWav), { recursive: true });
    const rate = req.rate ?? 1;
    // length_scale > 1 = slower speech
    const lengthScale = (1 / Math.max(0.6, Math.min(1.6, rate))).toFixed(3);
    const args = [
      '-m',
      'piper',
      '-m',
      model,
      '-f',
      req.outWav,
      '--length-scale',
      lengthScale,
      '--sentence-silence',
      '0.18',
    ];
    await new Promise<void>((resolve, reject) => {
      const child = spawn('python', args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', (d: Buffer) => (err += d.toString()));
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`piper failed: ${err.slice(-400)}`))));
      child.stdin.write(normalizeSpeech(req.text));
      child.stdin.end();
    });
    if (!fs.existsSync(req.outWav)) throw new Error('piper produced no audio file');
    const data = readWav(fs.readFileSync(req.outWav));
    const mono = toMono(data);
    return { sampleRate: data.sampleRate, channels: 1, samples: trimSilence(mono, data.sampleRate) };
  }
}

export class SapiProvider implements NarrationProvider {
  async info(): Promise<NarrationProviderInfo> {
    const voices = await listVoices();
    return {
      id: 'sapi',
      label: 'Windows voices (built in)',
      available: voices.length > 0,
      detail: voices.length ? 'Clear but mechanical. Always available.' : 'No Windows speech voices found',
      voices: voices.map((v) => ({ id: v.name, label: v.name.replace('Microsoft ', '').replace(' Desktop', ''), note: v.culture })),
    };
  }

  async speak(req: NarrationRequest): Promise<AudioData> {
    const voices = await listVoices();
    const voice = req.voice || pickVoice(voices);
    return synthesizeLine(normalizeSpeech(req.text), req.outWav, { voice, rate: 0 });
  }
}

export class ManualProvider implements NarrationProvider {
  async info(): Promise<NarrationProviderInfo> {
    return {
      id: 'manual',
      label: 'Imported audio',
      available: true,
      detail: 'Use your own recorded narration per line (WAV/MP3), or import one track and split it.',
      voices: [],
    };
  }

  async speak(req: NarrationRequest): Promise<AudioData> {
    if (!req.manualFile || !fs.existsSync(req.manualFile)) throw new Error('No audio file supplied for this line');
    const target = req.outWav.replace(/\.wav$/, '.wav');
    await exec('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', req.manualFile, '-ac', '1', '-ar', '44100', target], {
      timeout: 120_000,
    });
    const data = readWav(fs.readFileSync(target));
    const mono = toMono(data);
    return { sampleRate: data.sampleRate, channels: 1, samples: trimSilence(mono, data.sampleRate) };
  }
}

/**
 * ElevenLabs hook. Off by default, requires the user's own API key. Free-tier
 * usage is limited and commercial use of free-tier output has licence terms the
 * user must check; this app never ships a key and never requires one.
 */
export class ElevenLabsProvider implements NarrationProvider {
  async info(): Promise<NarrationProviderInfo> {
    const hasKey = !!process.env.ELEVENLABS_API_KEY;
    return {
      id: 'elevenlabs',
      label: 'ElevenLabs (optional, paid)',
      available: hasKey,
      detail: hasKey
        ? 'API key detected. Free tier is limited; check ElevenLabs licence terms before publishing.'
        : 'Set ELEVENLABS_API_KEY to enable. Free tier is limited and has attribution/licence terms.',
      voices: [
        { id: '21m00Tcm4TlvDq8ikWAM', label: 'Rachel', note: 'ElevenLabs' },
        { id: 'AZnzlk1XvdvUeBnXmlld', label: 'Domi', note: 'ElevenLabs' },
        { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam', note: 'ElevenLabs' },
      ],
      requiresKey: true,
    };
  }

  async speak(req: NarrationRequest): Promise<AudioData> {
    const key = req.apiKey || process.env.ELEVENLABS_API_KEY;
    if (!key) throw new Error('ElevenLabs API key is not configured');
    const voice = req.voice || '21m00Tcm4TlvDq8ikWAM';
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'xi-api-key': key },
      body: JSON.stringify({
        text: normalizeSpeech(req.text),
        model_id: 'eleven_turbo_v2_5',
        voice_settings: { stability: 0.4, similarity_boost: 0.75, style: 0.35 },
      }),
    });
    if (!res.ok) throw new Error(`ElevenLabs HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const tmp = `${req.outWav}.mp3`;
    fs.writeFileSync(tmp, buf);
    const target = req.outWav;
    await exec('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmp, '-ac', '1', '-ar', '44100', target], {
      timeout: 120_000,
    });
    fs.rmSync(tmp, { force: true });
    const data = readWav(fs.readFileSync(target));
    return { sampleRate: data.sampleRate, channels: 1, samples: trimSilence(toMono(data), data.sampleRate) };
  }
}

function trimSilence(samples: Float32Array, sampleRate: number): Float32Array {
  const threshold = 0.006;
  let start = 0;
  let end = samples.length - 1;
  while (start < end && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  const pad = Math.floor(sampleRate * 0.04);
  start = Math.max(0, start - pad);
  end = Math.min(samples.length - 1, end + pad);
  return samples.subarray(start, end + 1);
}

export function providerFor(id: NarrationProviderId, dataDir: string): NarrationProvider {
  switch (id) {
    case 'piper':
      return new PiperProvider(dataDir);
    case 'manual':
      return new ManualProvider();
    case 'elevenlabs':
      return new ElevenLabsProvider();
    case 'sapi':
    default:
      return new SapiProvider();
  }
}

export async function listProviders(dataDir: string): Promise<NarrationProviderInfo[]> {
  const providers = [new PiperProvider(dataDir), new SapiProvider(), new ManualProvider(), new ElevenLabsProvider()];
  return Promise.all(providers.map((p) => p.info()));
}

export { os };
