import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface FfmpegRunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(bin: string, args: string[], timeoutMs = 15 * 60_000): Promise<FfmpegRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${bin} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString();
      if (stdout.length > 400_000) stdout = stdout.slice(-200_000);
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

async function findBin(name: 'ffmpeg' | 'ffprobe'): Promise<string> {
  const candidates = [process.env[`BUILDERAI_${name.toUpperCase()}`], name];
  for (const c of candidates.filter(Boolean) as string[]) {
    try {
      const probe = await run(c, ['-version'], 10_000);
      if (probe.code === 0) return c;
    } catch {
      /* try next */
    }
  }
  throw new Error(`${name} not found on PATH. Install FFmpeg or set BUILDERAI_${name.toUpperCase()}.`);
}

export async function ffmpegAvailable(): Promise<{ ok: boolean; version?: string; detail: string }> {
  try {
    const bin = await findBin('ffmpeg');
    const res = await run(bin, ['-version'], 10_000);
    const first = res.stderr.split(/\r?\n/)[0] || '';
    return { ok: true, version: first.replace('ffmpeg version ', '').split(' ')[0], detail: first };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

export interface AssembleOptions {
  framesDir: string;
  audioPath: string;
  outPath: string;
  fps: number;
  crf?: number;
  onLog?: (line: string) => void;
}

/** Encode the rendered frame sequence + mixed audio into a Shorts-ready MP4. */
export async function assembleVideo(opts: AssembleOptions): Promise<string> {
  const ffmpeg = await findBin('ffmpeg');
  fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });
  const pattern = path.join(opts.framesDir, 'f%06d.jpg').replace(/\\/g, '/');
  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-framerate',
    String(opts.fps),
    '-i',
    pattern,
    '-i',
    opts.audioPath,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    String(opts.crf ?? 19),
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-x264-params',
    'keyint=60:min-keyint=30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-shortest',
    '-movflags',
    '+faststart',
    opts.outPath,
  ];
  opts.onLog?.(`ffmpeg ${args.join(' ')}`);
  const res = await run(ffmpeg, args);
  if (res.code !== 0) throw new Error(`ffmpeg failed (${res.code}): ${res.stderr.slice(-1200)}`);
  if (!fs.existsSync(opts.outPath) || fs.statSync(opts.outPath).size < 10_000) {
    throw new Error('ffmpeg produced no usable output file');
  }
  return opts.outPath;
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  videoCodec?: string;
  audioCodec?: string;
  bitrate: number;
}

export async function probe(file: string): Promise<ProbeResult> {
  const ffprobe = await findBin('ffprobe');
  const args = [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    file,
  ];
  const res = await run(ffprobe, args, 60_000);
  if (res.code !== 0) throw new Error(`ffprobe failed: ${res.stderr.slice(-500)}`);
  const json = JSON.parse(res.stdout.trim()) as {
    streams: Array<{ codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; avg_frame_rate?: string }>;
    format: { duration?: string; bit_rate?: string };
  };
  const v = json.streams.find((s) => s.codec_type === 'video');
  const a = json.streams.find((s) => s.codec_type === 'audio');
  const [num, den] = (v?.avg_frame_rate || v?.r_frame_rate || '30/1').split('/').map(Number);
  return {
    duration: Number(json.format.duration ?? 0),
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    fps: den ? num / den : 30,
    hasAudio: !!a,
    videoCodec: v?.codec_name,
    audioCodec: a?.codec_name,
    bitrate: Number(json.format.bit_rate ?? 0),
  };
}

/** Sample frames for QA into a directory at the given rate. */
export async function sampleFrames(video: string, outDir: string, fps = 2): Promise<string[]> {
  const ffmpeg = await findBin('ffmpeg');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const pattern = path.join(outDir, 'q%04d.jpg').replace(/\\/g, '/');
  const res = await run(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-i', video, '-vf', `fps=${fps}`, '-q:v', '5', pattern]);
  if (res.code !== 0) throw new Error(`Frame sampling failed: ${res.stderr.slice(-600)}`);
  return fs
    .readdirSync(outDir)
    .filter((f) => f.endsWith('.jpg'))
    .sort()
    .map((f) => path.join(outDir, f));
}

/** Build a contact sheet of representative frames for human/vision review. */
export async function contactSheet(video: string, outPath: string, count = 16): Promise<string> {
  const ffmpeg = await findBin('ffmpeg');
  const cols = 4;
  const rows = Math.ceil(count / cols);
  const res = await run(ffmpeg, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    video,
    '-vf',
    `select='not(mod(n,${Math.max(1, Math.round(900 / count))}))',scale=270:480,drawtext=text='%{n}':x=8:y=8:fontsize=20:fontcolor=white@0.8:box=1:boxcolor=black@0.5,tile=${cols}x${rows}`,
    '-frames:v',
    '1',
    outPath,
  ]);
  if (res.code !== 0) {
    // drawtext may be unavailable in some builds; retry without the label
    const retry = await run(ffmpeg, [
      '-y', '-hide_banner', '-loglevel', 'error', '-i', video,
      '-vf', `select='not(mod(n,${Math.max(1, Math.round(900 / count))}))',scale=270:480,tile=${cols}x${rows}`,
      '-frames:v', '1', outPath,
    ]);
    if (retry.code !== 0) throw new Error(`Contact sheet failed: ${retry.stderr.slice(-500)}`);
  }
  return outPath;
}

/** Mean luma per sampled frame, used for black/blank frame detection. */
export async function lumaSeries(video: string): Promise<number[]> {
  const ffmpeg = await findBin('ffmpeg');
  const res = await run(ffmpeg, [
    '-hide_banner',
    '-i',
    video,
    '-vf',
    'fps=2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-',
    '-f',
    'null',
    '-',
  ]);
  const values: number[] = [];
  for (const line of (res.stdout + '\n' + res.stderr).split(/\r?\n/)) {
    const m = line.match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
    if (m) values.push(Number(m[1]));
  }
  return values;
}

export interface AudioStats {
  meanDb: number;
  maxDb: number;
  clipped: boolean;
  silent: boolean;
}

export async function audioStats(file: string): Promise<AudioStats> {
  const ffmpeg = await findBin('ffmpeg');
  const res = await run(ffmpeg, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  const mean = res.stderr.match(/mean_volume:\s*(-?[0-9.]+) dB/);
  const max = res.stderr.match(/max_volume:\s*(-?[0-9.]+) dB/);
  const meanDb = mean ? Number(mean[1]) : -99;
  const maxDb = max ? Number(max[1]) : -99;
  return { meanDb, maxDb, clipped: maxDb > -0.05, silent: meanDb < -50 };
}

/** Detect frozen stretches (no pixel movement) to catch static "animation". */
export async function freezeSegments(video: string): Promise<Array<{ start: number; end: number }>> {
  const ffmpeg = await findBin('ffmpeg');
  const res = await run(ffmpeg, [
    '-hide_banner',
    '-i',
    video,
    '-vf',
    'freezedetect=n=0.002:d=0.8',
    '-f',
    'null',
    '-',
  ]);
  const segs: Array<{ start: number; end: number }> = [];
  let open: number | null = null;
  for (const line of res.stderr.split(/\r?\n/)) {
    const s = line.match(/freeze_start:\s*([0-9.]+)/);
    const e = line.match(/freeze_end:\s*([0-9.]+)/);
    if (s) open = Number(s[1]);
    if (e && open !== null) {
      segs.push({ start: open, end: Number(e[1]) });
      open = null;
    }
  }
  if (open !== null) segs.push({ start: open, end: 999 });
  return segs;
}

/** Count hard scene changes to verify pacing. */
export async function sceneChangeCount(video: string, threshold = 0.32): Promise<number> {
  const ffmpeg = await findBin('ffmpeg');
  const res = await run(ffmpeg, [
    '-hide_banner', '-i', video,
    '-vf', `select='gt(scene,${threshold})',metadata=print:key=lavfi.scene_score:file=-`,
    '-f', 'null', '-',
  ]);
  return ((res.stdout + res.stderr).match(/lavfi\.scene_score=/g) || []).length;
}

export { findBin as findFfmpegBin };

/** One JPEG frame at a timestamp, for the vision reviewer. */
export async function frameAt(video: string, at: number, outPath: string, width = 540): Promise<Buffer> {
  const ffmpeg = await findBin('ffmpeg');
  const out = outPath.split(String.fromCharCode(92)).join('/');
  const res = await run(ffmpeg, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-ss', at.toFixed(2), '-i', video, '-frames:v', '1',
    '-vf', `scale=${width}:-2`, '-q:v', '4', out,
  ]);
  if (res.code !== 0) throw new Error(`Frame grab failed: ${res.stderr.slice(-400)}`);
  return fs.readFileSync(outPath);
}
