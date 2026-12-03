import pino from 'pino';
import { downloadMediaMessage } from '@whiskeysockets/baileys';

const silent = pino({ level: 'silent' });

// Buka pembungkus pesan (sekali lihat, ephemeral, caption dokumen)
export function unwrap(message) {
  let m = message || {};
  for (let i = 0; i < 4; i++) {
    if (m.ephemeralMessage) m = m.ephemeralMessage.message;
    else if (m.viewOnceMessage) m = m.viewOnceMessage.message;
    else if (m.viewOnceMessageV2) m = m.viewOnceMessageV2.message;
    else if (m.documentWithCaptionMessage) m = m.documentWithCaptionMessage.message;
    else break;
  }
  return m || {};
}

// Pesan yang di-reply, dalam bentuk key + message agar bisa diunduh
export function getQuoted(msg) {
  const m = unwrap(msg.message);
  const ctx = m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo || m.audioMessage?.contextInfo || m.documentMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  return {
    key: { remoteJid: msg.key.remoteJid, fromMe: false, id: ctx.stanzaId, participant: ctx.participant },
    message: unwrap(ctx.quotedMessage),
  };
}

// Cari media (kinds = ['imageMessage', ...]) di pesan sendiri lalu di pesan yang di-reply
export function findMedia(msg, kinds) {
  const candidates = [{ key: msg.key, message: unwrap(msg.message) }, getQuoted(msg)];
  for (const c of candidates) {
    if (!c?.message) continue;
    const type = kinds.find((k) => c.message[k]);
    if (type) return { key: c.key, message: c.message, type, info: c.message[type] };
  }
  return null;
}

export async function downloadMedia(sock, found) {
  return downloadMediaMessage(
    { key: found.key, message: found.message },
    'buffer',
    {},
    { logger: silent, reuploadRequest: sock.updateMediaMessage },
  );
}

export function textOf(msg) {
  const m = unwrap(msg.message);
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption ||
    m.videoMessage?.caption || m.documentMessage?.caption || '';
}

export function quotedTextOf(msg) {
  const q = getQuoted(msg);
  return q ? (q.message.conversation || q.message.extendedTextMessage?.text || '') : '';
}
