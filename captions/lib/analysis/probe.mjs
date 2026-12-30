import { execFile } from "node:child_process";
import { open } from "node:fs/promises";
import { promisify } from "node:util";
import { MAX_AD_SECONDS } from "./limits.mjs";

const run = promisify(execFile);

// an error whose message is safe to show the user
export class UploadError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// walks the top-level MP4 boxes, to catch other file types and files that were cut off
// (ffprobe alone accepts a cut-off file if its index happens to sit at the front)
async function checkBoxes(path) {
  const notMp4 = () => new UploadError("That file isn't an MP4 video.", 415);
  const damaged = () => new UploadError("Couldn't read that video. The file may be damaged or incomplete.", 422);

  const file = await open(path);
  try {
    const { size } = await file.stat();
    const head = Buffer.alloc(16);
    const seen = new Set();
    for (let offset = 0; offset + 8 <= size; ) {
      head.fill(0);
      await file.read(head, 0, 16, offset);
      const type = head.toString("latin1", 4, 8);
      // "qt  " marks a QuickTime .mov
      if (offset === 0 && (type !== "ftyp" || head.toString("latin1", 8, 12) === "qt  ")) throw notMp4();

      let length = head.readUInt32BE(0);
      if (length === 1) length = Number(head.readBigUInt64BE(8)); // big boxes use a 64-bit size
      if (length === 0) length = size - offset; // runs to the end of the file
      if (length < 8 || offset + length > size) {
        if (["moov", "mdat", "moof"].includes(type)) throw damaged();
        break; // stray bytes after the video don't matter
      }
      seen.add(type);
      offset += length;
    }
    if (!seen.has("ftyp")) throw notMp4();
    if (!seen.has("moov")) throw damaged();
  } finally {
    await file.close();
  }
}

function parseRate(text) {
  const [frames, seconds = 1] = String(text).split("/").map(Number);
  const rate = frames / seconds;
  return rate > 0 && Number.isFinite(rate) ? rate : null;
}

export async function probeVideo(path) {
  await checkBoxes(path);

  let data;
  try {
    // forcing the MP4 reader and local files only stops a disguised file from making ffprobe fetch URLs
    const { stdout } = await run(
      process.env.FFPROBE_PATH || "ffprobe",
      ["-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-print_format", "json", "-show_format", "-show_streams", path],
      { timeout: 30_000 },
    );
    data = JSON.parse(stdout);
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new UploadError("The server can't read videos yet: install FFmpeg, or set FFPROBE_PATH to ffprobe.", 500);
    }
    throw new UploadError("Couldn't read that video. The file may be damaged or incomplete.", 422);
  }

  const video = data.streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!video) throw new UploadError("That MP4 has no video track.", 422);

  const duration = Number(data.format.duration);
  const frameRate = parseRate(video.avg_frame_rate) ?? parseRate(video.r_frame_rate);
  if (!(duration > 0) || !video.width || !video.height || !frameRate) {
    throw new UploadError("Couldn't read that video's length, size or frame rate.", 422);
  }
  if (duration > MAX_AD_SECONDS) {
    throw new UploadError(`Reference ads can be up to ${MAX_AD_SECONDS} seconds. This one is ${duration.toFixed(1)}.`, 422);
  }

  // phones often store video sideways with a rotation flag, so report the size you actually see
  const rotation = video.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0;
  const sideways = Math.abs(Number(rotation)) % 180 === 90;

  return {
    durationSec: Math.round(duration * 1000) / 1000,
    width: sideways ? video.height : video.width,
    height: sideways ? video.width : video.height,
    frameRate: Math.round(frameRate * 1000) / 1000,
    codec: video.codec_name,
    hasAudio: data.streams.some((s) => s.codec_type === "audio"),
  };
}
