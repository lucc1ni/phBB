import { writeFile, readFile } from 'node:fs/promises';
import { ffmpeg, tmpFile, removeFiles } from './utils.js';

// Audio/voice note apa pun jadi OGG Opus mono 48 kHz (format voice note WhatsApp)
export async function toVoiceNote(buf) {
  const input = await tmpFile('bin');
  const output = await tmpFile('ogg');
  try {
    await writeFile(input, buf);
    await ffmpeg(['-y', '-i', input, '-vn', '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', '-f', 'ogg', output]);
    return await readFile(output);
  } finally {
    await removeFiles(input, output);
  }
}
