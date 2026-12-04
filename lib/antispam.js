// Anti-spam: lebih dari 6 pesan perintah/tag dalam 10 detik = diabaikan 2 menit. Di memori.
const WINDOW_MS = 10e3;
const MAX_MSG = 6;
const MUTE_MS = 2 * 60e3;
const recent = new Map();
const muted = new Map();

// Mengembalikan 'mute' saat baru di-mute, 'muted' jika masih dalam masa mute, atau null
export function spamCheck(who, now = Date.now()) {
  if ((muted.get(who) || 0) > now) return 'muted';
  const list = (recent.get(who) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  if (list.length > MAX_MSG) {
    muted.set(who, now + MUTE_MS);
    recent.delete(who);
    return 'mute';
  }
  recent.set(who, list);
  return null;
}
