import { mkdir, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const stamp = () => new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
export const log = {
  info: (...a) => console.log(stamp(), 'INFO ', ...a),
  warn: (...a) => console.warn(stamp(), 'WARN ', ...a),
  error: (...a) => console.error(stamp(), 'ERROR', ...a),
};

const startedAt = Date.now();
export const uptime = () => {
  let s = Math.floor((Date.now() - startedAt) / 1000);
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  return `${d ? d + 'h ' : ''}${h}j ${m}m ${s}d`;
};

// Nama file sementara di folder tmp/ (dibersihkan setelah dipakai)
export async function tmpFile(ext) {
  await mkdir('tmp', { recursive: true });
  return `tmp/${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`;
}

export async function removeFiles(...files) {
  for (const f of files) await unlink(f).catch(() => {});
}

// Jalankan ffmpeg dengan batas waktu. Gagal = error berisi potongan stderr.
export function ffmpeg(args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args]);
    let err = '';
    p.stderr.on('data', (d) => { if (err.length < 2000) err += d; });
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('FFMPEG_TIMEOUT')); }, timeoutMs);
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error('FFMPEG_FAILED: ' + err.slice(-300)));
    });
  });
}

// Pembatas cepat per user dan per perintah. Mengembalikan sisa detik jika masih cooldown.
const lastUse = new Map();
export function checkCooldown(key, ms) {
  const now = Date.now();
  const last = lastUse.get(key) || 0;
  if (now - last < ms) return Math.ceil((ms - (now - last)) / 1000);
  lastUse.set(key, now);
  return 0;
}
