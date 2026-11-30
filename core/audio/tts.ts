import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readWav, toMono, type AudioData } from './wav';

const exec = promisify(execFile);

export interface VoiceInfo {
  name: string;
  culture: string;
}

export interface TtsOptions {
  voice?: string;
  /** SAPI rate, -10..10 (0 = normal) */
  rate?: number;
  volume?: number;
}

const PS_LIST = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture }
$s.Dispose()
`;

/** List offline Windows SAPI voices. Returns [] when speech is unavailable. */
export async function listVoices(): Promise<VoiceInfo[]> {
  if (os.platform() !== 'win32') return [];
  try {
    const { stdout } = await exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS_LIST], { timeout: 20_000 });
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes('|'))
      .map((l) => {
        const [name, culture] = l.split('|');
        return { name, culture };
      });
  } catch {
    return [];
  }
}

export function pickVoice(voices: VoiceInfo[], voice?: string): string | undefined {
  if (voice && voices.some((v) => v.name === voice)) return voice;
  const english = voices.filter((v) => v.culture.toLowerCase().startsWith('en'));
  // Zira is the most natural en-US voice shipped with Windows
  return (english.find((v) => /zira/i.test(v.name)) || english[0] || voices[0])?.name;
}

/**
 * Synthesize one narration line to a WAV file using Windows SAPI.
 * Text is passed through a UTF-8 temp file to avoid any quoting issues.
 */
export async function synthesizeLine(text: string, outWav: string, opts: TtsOptions = {}): Promise<AudioData> {
  if (os.platform() !== 'win32') throw new Error('Offline narration currently requires Windows SAPI.');
  fs.mkdirSync(path.dirname(outWav), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'builderai-tts-'));
  const txt = path.join(tmpDir, 'line.txt');
  const script = path.join(tmpDir, 'speak.ps1');
  fs.writeFileSync(txt, text, 'utf8');
  const rate = Math.max(-10, Math.min(10, opts.rate ?? 1));
  const volume = Math.max(0, Math.min(100, opts.volume ?? 100));
  const voice = opts.voice ? opts.voice.replace(/'/g, "''") : '';
  fs.writeFileSync(
    script,
    `Add-Type -AssemblyName System.Speech
$ErrorActionPreference = 'Stop'
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.Rate = ${rate}
$s.Volume = ${volume}
${voice ? `try { $s.SelectVoice('${voice}') } catch {}` : ''}
$s.SetOutputToWaveFile('${outWav.replace(/'/g, "''")}')
$text = Get-Content -Raw -Encoding UTF8 '${txt.replace(/'/g, "''")}'
$s.Speak($text)
$s.Dispose()
`,
    'utf8',
  );
  try {
    await exec('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { timeout: 120_000 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  const data = readWav(fs.readFileSync(outWav));
  const mono = toMono(data);
  return { sampleRate: data.sampleRate, channels: 1, samples: mono };
}
