// Menulis metadata pack (watermark) ke WebP sticker lewat chunk EXIF, format yang dibaca WhatsApp.
export const WATERMARK = '@p1staworld';

function readChunks(buf) {
  const chunks = [];
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const name = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    const data = buf.subarray(pos + 8, pos + 8 + size);
    chunks.push({ name, data });
    pos += 8 + size + (size % 2);
  }
  return chunks;
}

// Ukuran gambar dari chunk VP8 atau VP8L (dibutuhkan kalau harus menambah VP8X)
function imageSize(chunks) {
  const vp8x = chunks.find((c) => c.name === 'VP8X');
  if (vp8x) return { w: 1 + vp8x.data.readUIntLE(4, 3), h: 1 + vp8x.data.readUIntLE(7, 3) };
  const vp8l = chunks.find((c) => c.name === 'VP8L');
  if (vp8l) {
    const b = vp8l.data;
    return { w: 1 + (b[1] | (b[2] << 8) | ((b[3] & 0x3f) << 16)), h: 1 + (((b[3] & 0xc0) >> 6) | (b[4] << 2) | ((b[5] & 0x0f) << 10)) };
  }
  const vp8 = chunks.find((c) => c.name === 'VP8 ');
  if (vp8) return { w: vp8.data.readUInt16LE(6) & 0x3fff, h: vp8.data.readUInt16LE(8) & 0x3fff };
  throw new Error('WEBP_NO_IMAGE');
}

function exifChunk(json) {
  const payload = Buffer.from(JSON.stringify(json), 'utf8');
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);       // offset IFD0
  tiff.writeUInt16LE(1, 8);       // 1 entry
  tiff.writeUInt16LE(0x5741, 10); // tag WhatsApp
  tiff.writeUInt16LE(7, 12);      // tipe UNDEFINED
  tiff.writeUInt32LE(payload.length, 14);
  tiff.writeUInt32LE(26, 18);     // data tepat setelah IFD
  tiff.writeUInt32LE(0, 22);      // akhir IFD
  const exif = Buffer.concat([tiff, payload]);
  const head = Buffer.alloc(8);
  head.write('EXIF', 0, 'ascii');
  head.writeUInt32LE(exif.length, 4);
  return Buffer.concat([head, exif, exif.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}

export function addStickerMetadata(webp, pack = WATERMARK) {
  const json = {
    'sticker-pack-id': 'p1staworld',
    'sticker-pack-name': pack,
    'sticker-pack-publisher': pack,
    'emojis': ['🤖'],
  };
  let chunks = readChunks(webp);
  let out;
  const vp8x = chunks.find((c) => c.name === 'VP8X');
  if (vp8x) {
    chunks = chunks.filter((c) => c.name !== 'EXIF');
    const body = Buffer.concat(chunks.map((c) => {
      const h = Buffer.alloc(8);
      h.write(c.name, 0, 'ascii');
      h.writeUInt32LE(c.data.length, 4);
      return Buffer.concat([h, c.data, c.data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    }));
    const fixed = Buffer.from(body);
    // set flag EXIF (0x08) pada VP8X
    const flagsOff = fixed.indexOf(Buffer.from('VP8X'));
    fixed[flagsOff + 8] |= 0x08;
    out = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), fixed, exifChunk(json)]);
  } else {
    // Sisipkan chunk VP8X dulu supaya EXIF bisa dibaca
    const { w, h } = imageSize(chunks);
    const vp = Buffer.alloc(18);
    vp.write('VP8X', 0, 'ascii');
    vp.writeUInt32LE(10, 4);
    vp[8] = 0x08;
    vp.writeUIntLE(w - 1, 12, 3);
    vp.writeUIntLE(h - 1, 15, 3);
    const body = Buffer.concat(chunks.map((c) => {
      const hd = Buffer.alloc(8);
      hd.write(c.name, 0, 'ascii');
      hd.writeUInt32LE(c.data.length, 4);
      return Buffer.concat([hd, c.data, c.data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    }));
    out = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), vp, body, exifChunk(json)]);
  }
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}
