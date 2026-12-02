// Pembuat sticker dari foto (perintah !stc): foto langsung atau foto yang di-reply.
import sharp from 'sharp';
import { downloadMediaMessage, normalizeMessageContent } from '@xbibzlibrary/whatsbibz';
import { addStickerMetadata } from './stickermeta.js';

// Pesan yang berisi foto: foto langsung atau foto yang di-reply (dipakai !stc dan !hd)
export function getImageTarget(msg) {
  const current = normalizeMessageContent(msg.message);
  if (current?.imageMessage) return msg;
  const ctx = current?.extendedTextMessage?.contextInfo;
  const quoted = normalizeMessageContent(ctx?.quotedMessage);
  if (!quoted?.imageMessage || !ctx?.stanzaId) throw new Error('NO_IMAGE');
  return {
    key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant },
    message: { imageMessage: quoted.imageMessage },
  };
}

export async function makeStickerFromImage(msg) {
  const target = getImageTarget(msg);
  const buffer = await downloadMediaMessage(target, 'buffer', {});
  const webp = await sharp(buffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90 })
    .toBuffer();
  return addStickerMetadata(webp);
}
