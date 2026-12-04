import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { removeFiles } from './utils.js';

// Platform yang diizinkan per perintah
export const HOSTS = {
  youtube: ['youtube.com', 'youtu.be'],
  instagram: ['instagram.com', 'instagr.am'],
  tiktok: ['tiktok.com'],
  facebook: ['facebook.com', 'fb.watch', 'fb.com'],
  any: ['youtube.com', 'youtu.be', 'instagram.com', 'tiktok.com', 'facebook.com', 'fb.watch', 'x.com', 'twitter.com'],
};

export function extractUrl(text = '') {
  const m = text.match(/https?:\/\/[^\s]+/i);
  return m ? m[0].replace(/[),.]+$/, '') : null;
}

export function hostAllowed(url, list) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '').replace(/^m\./, '');
    return list.some((d) => host === d || host.endsWith('.' + d));
  } catch {
    return false;
  }
}

// Minta link file ke API downloader (DL_API_URL). Error dikembalikan sebagai kode.
export async function resolveMedia(url, type) {
  if (!config.dlApi) throw new Error('DL_NOT_CONFIGURED');
  const api = new URL(config.dlApi);
  api.searchParams.set('url', url);
  api.searchParams.set('type', type);
  const res = await fetch(api, {
    headers: config.dlApiKey ? { Authorization: `Bearer ${config.dlApiKey}` } : {},
    signal: AbortSignal.timeout(60000),
  });
  if (res.status === 429) throw new Error('DL_LIMIT');
  if (!res.ok) throw new Error('DL_API_' + res.status);
  const data = await res.json().catch(() => ({}));
  const link = data.url || data.result?.url || data.data?.url;
  if (!link) throw new Error('DL_NO_LINK');
  return { link, title: data.title || data.result?.title || '' };
}

// Unduh file hasil dengan batas ukuran
export async function fetchFile(link) {
  const res = await fetch(link, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('DL_FILE_' + res.status);
  const max = config.dlMaxMb * 1024 * 1024;
  if (Number(res.headers.get('content-length') || 0) > max) throw new Error('DL_TOO_LARGE');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > max) throw new Error('DL_TOO_LARGE');
  return { buf, mime: res.headers.get('content-type') || 'application/octet-stream' };
}

// Jalankan yt-dlp (bin/yt-dlp) dengan batas waktu. Mengembalikan stdout.
function runYtdlp(args, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    const p = spawn('bin/yt-dlp', args);
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { if (out.length < 5000) out += d; });
    p.stderr.on('data', (d) => { if (err.length < 2000) err += d; });
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve(out);
      if (/larger than max-filesize|File is larger/i.test(err)) return reject(new Error('DL_TOO_LARGE'));
      console.error('yt-dlp gagal:', err.trim().split('\n').slice(-2).join(' | '));
      reject(new Error('DL_NO_LINK'));
    });
  });
}

// Unduh lewat yt-dlp tanpa API key. Hasil: { buf, mime, title }
export async function downloadWithYtdlp(url, type) {
  await mkdir('tmp', { recursive: true });
  const id = `dl-${Date.now()}-${randomBytes(4).toString('hex')}`;
  const args = ['--no-playlist', '--no-simulate', '--no-warnings', '--no-part',
    '--max-filesize', `${config.dlMaxMb}M`,
    '--print', 'after_move:%(title)s',
    '-o', `tmp/${id}.%(ext)s`];
  if (type === 'audio') args.push('-x', '--audio-format', 'mp3');
  else args.push('-f', 'bv*[ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b', '--merge-output-format', 'mp4', '--remux-video', 'mp4');
  args.push(url);

  try {
    const out = await runYtdlp(args);
    const title = out.trim().split('\n').pop() || '';
    const name = (await readdir('tmp')).find((f) => f.startsWith(id + '.'));
    if (!name) throw new Error('DL_NO_LINK');
    const file = `tmp/${name}`;
    const buf = await readFile(file);
    await removeFiles(file);
    if (buf.length > config.dlMaxMb * 1024 * 1024) throw new Error('DL_TOO_LARGE');
    const mime = name.endsWith('.mp3') ? 'audio/mpeg' : 'video/mp4';
    return { buf, mime, title };
  } finally {
    // Bersihkan sisa file sementara bila ada yang gagal di tengah jalan
    const left = (await readdir('tmp').catch(() => [])).filter((f) => f.startsWith(id + '.'));
    await removeFiles(...left.map((f) => `tmp/${f}`));
  }
}

// Cari judul di YouTube, ambil hasil teratas, lalu unduh sebagai audio. Hasil: { buf, mime, title }
export function searchAudio(query) {
  return downloadWithYtdlp(`ytsearch1:${query}`, 'audio');
}

// Pilih sumber: API jika DL_API_URL diisi, jika tidak pakai yt-dlp
export async function download(url, type) {
  if (config.dlApi) {
    const { link, title } = await resolveMedia(url, type);
    return { ...(await fetchFile(link)), title };
  }
  return downloadWithYtdlp(url, type);
}
