// Sound sticker (perintah !sticker) dengan watermark. Alurnya sama dengan sendVideoAsSoundSticker
// dari library, hanya stiker WebP-nya diberi metadata pack sebelum diupload.
import {
  convertVideoToSoundSticker,
  prepareWAMessageMedia,
  generateWAMessageFromContent,
  proto,
} from '@xbibzlibrary/whatsbibz';
import { addStickerMetadata } from './stickermeta.js';

export async function sendSoundSticker(sock, jid, video, quoted) {
  const converted = await convertVideoToSoundSticker(video, { startSeconds: 0 });
  const sticker = addStickerMetadata(converted.sticker);
  const { stickerMessage } = await prepareWAMessageMedia({
    sticker, mimetype: 'image/webp', width: 512, height: 512, isAnimated: true,
  }, { upload: sock.waUploadToServer });
  const { audioMessage } = await prepareWAMessageMedia({
    audio: converted.audio, mimetype: 'audio/ogg; codecs=opus', seconds: converted.seconds, ptt: false,
  }, { upload: sock.waUploadToServer });
  if (!stickerMessage || !audioMessage || !stickerMessage.directPath || !audioMessage.directPath) {
    throw new Error('UPLOAD_FAILED');
  }
  stickerMessage.audioMessage = audioMessage;
  const content = { audioStickerMessage: { message: { stickerMessage } } };
  // Clone dulu supaya pesan masuk tidak berubah
  const q = quoted
    ? proto.WebMessageInfo.decode(proto.WebMessageInfo.encode(proto.WebMessageInfo.fromObject(quoted)).finish())
    : undefined;
  const full = generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted: q });
  await sock.relayMessage(jid, full.message, { messageId: full.key.id });
  return full;
}
