import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
export const RATE = 16000;
const FRAME = 480; // samples in 30 ms
// real media containers only, so a playlist dressed up as a video can't make FFmpeg open other files
export const FORMATS = "mov,mp4,m4a,matroska,webm,mp3,wav,w64,ogg,flac,aac,avi,mpegts,mpeg,flv,asf,aiff,amr,caf,ac3,eac3";

export class AudioError extends Error {}

// writes the soundtrack as raw 16 kHz mono; returns false if the file has no audio
export async function extractAudio(input, output) {
  try {
    await run(process.env.FFMPEG_PATH || "ffmpeg", [
      "-v", "error", "-nostdin", "-y", "-protocol_whitelist", "file", "-format_whitelist", FORMATS,
      "-i", input, "-map", "0:a:0",
      // first_pts=0 pads a late-starting soundtrack, so times match the video
      "-af", `aresample=${RATE}:first_pts=0`, "-ac", "1", "-f", "s16le", output,
    ], { maxBuffer: 64 * 1024 * 1024 });
    return true;
  } catch (err) {
    if (err.code === "ENOENT") throw new AudioError("Install FFmpeg, or set FFMPEG_PATH to ffmpeg.");
    if (/matches no streams/.test(err.stderr)) return false;
    throw new AudioError("Couldn't read any audio from that file. It may be damaged or not a media file.");
  }
}

// loudness in dB of every 30 ms
export async function loudness(pcmPath) {
  const db = [];
  let rest = Buffer.alloc(0);
  for await (const chunk of createReadStream(pcmPath)) {
    const buf = Buffer.concat([rest, chunk]);
    let at = 0;
    for (; at + FRAME * 2 <= buf.length; at += FRAME * 2) {
      let sum = 0;
      for (let i = at; i < at + FRAME * 2; i += 2) sum += (buf.readInt16LE(i) / 32768) ** 2;
      db.push(10 * Math.log10(sum / FRAME + 1e-10));
    }
    rest = buf.subarray(at);
  }
  return db;
}

// gpt-transcribe returns no timestamps, so speech is cut at its pauses and each piece timed here
export function findSpeech(db) {
  if (!db.length) return [];
  const sorted = [...db].sort((a, b) => a - b);
  const loud = sorted[Math.floor(db.length * 0.95)];
  // "quiet" is a third of the way from the background (silence or music) up to the speech level
  const floor = Math.max(sorted[Math.floor(db.length * 0.1)], loud - 45);
  const quiet = Math.max(-55, Math.min(floor + (loud - floor) / 3, loud - 6));
  const voiced = db.map((v) => v > quiet);

  const frames = (seconds) => Math.round(seconds / 0.03);
  const seconds = (frame) => Math.round(frame * 30) / 1000;
  const pauseAt = (i) => !voiced.slice(i, i + frames(0.3)).includes(true);
  const pieces = [];

  for (let from = voiced.indexOf(true); from !== -1; ) {
    const limit = Math.min(from + frames(8), db.length);
    let to = from + 1;
    while (to < limit && !(to - from >= frames(1) && pauseAt(to))) to++;
    if (to === limit && limit < db.length) {
      // no pause within 8 seconds, so cut at the quietest moment in the second half
      for (let i = from + frames(4), lowest = Infinity; i < limit; i++) {
        if (db[i] < lowest) [lowest, to] = [db[i], i];
      }
    }
    const last = voiced.lastIndexOf(true, to - 1);
    // skip clicks too short to hold a word
    if (voiced.slice(from, last + 1).filter(Boolean).length >= frames(0.2)) {
      pieces.push({ start: seconds(from), end: seconds(last + 1) });
    }
    from = voiced.indexOf(true, to);
  }
  return pieces;
}

// cuts one piece out of the raw audio as a small WAV file
export async function wavClip(pcmPath, start, end) {
  const from = Math.round(start * RATE) * 2;
  const data = Buffer.alloc(Math.round(end * RATE) * 2 - from);
  const file = await open(pcmPath);
  let length;
  try {
    length = (await file.read(data, 0, data.length, from)).bytesRead;
  } finally {
    await file.close();
  }

  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // uncompressed
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(length, 40);
  return Buffer.concat([header, data.subarray(0, length)]);
}
