// Pembuat sticker dari foto (perintah !stc): foto langsung atau foto yang di-reply.
import sharp from 'sharp';
import { downloadMediaMessage, normalizeMessageContent } from '@xbibzlibrary/whatsbibz';

export async function makeStickerFromImage(msg) {
  const current = normalizeMessageContent(msg.message);
  let target;
  if (current?.imageMessage) {
    target = msg;
  } else {
    const ctx = current?.extendedTextMessage?.contextInfo;
    const quoted = normalizeMessageContent(ctx?.quotedMessage);
    if (!quoted?.imageMessage || !ctx?.stanzaId) throw new Error('NO_IMAGE');
    target = {
      key: { remoteJid: msg.key.remoteJid, id: ctx.stanzaId, participant: ctx.participant },
      message: { imageMessage: quoted.imageMessage },
    };
  }
  const buffer = await downloadMediaMessage(target, 'buffer', {});
  return sharp(buffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 90 })
    .toBuffer();
}
