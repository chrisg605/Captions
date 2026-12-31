import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAd, sourcePath } from "../lib/analysis/job.mjs";

const tmp = mkdtempSync(path.join(tmpdir(), "captionx-"));
process.env.DATA_DIR = path.join(tmp, "data");
after(() => rmSync(tmp, { recursive: true, force: true }));

// builds a small test video with ffmpeg and returns it the way an upload would arrive
function clip(name, ...args) {
  const out = path.join(tmp, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args, out]);
  return new File([readFileSync(out)], name, { type: "video/mp4" });
}
const picture = (size, rate, seconds) => ["-f", "lavfi", "-i", `testsrc2=size=${size}:rate=${rate}:duration=${seconds}`];
const tone = (seconds) => ["-f", "lavfi", "-i", `sine=duration=${seconds}`];
const h264 = ["-c:v", "libx264", "-pix_fmt", "yuv420p"];
const stored = () => readdirSync(path.join(tmp, "data", "ads"));
const upload = (file) => createAd(file.name, file.stream());

test("reads duration, resolution and frame rate", async () => {
  const ad = await upload(clip("ok.mp4", ...picture("360x640", 30, 2), ...tone(2), ...h264, "-c:a", "aac", "-shortest"));
  assert.deepEqual([ad.width, ad.height, ad.frameRate, ad.codec, ad.hasAudio], [360, 640, 30, "h264", true]);
  assert.ok(Math.abs(ad.durationSec - 2) < 0.1);
  assert.ok(existsSync(sourcePath(ad.id)));
});

test("handles fractional frame rates and silent video", async () => {
  const ad = await upload(clip("ntsc.mp4", ...picture("320x240", "30000/1001", 2), ...h264));
  assert.equal(ad.frameRate, 29.97);
  assert.equal(ad.hasAudio, false);
});

test("swaps width and height for rotated phone video", async () => {
  clip("wide.mp4", ...picture("640x360", 30, 1), ...h264);
  const ad = await upload(clip("turned.mp4", "-display_rotation", "90", "-i", path.join(tmp, "wide.mp4"), "-c", "copy"));
  assert.deepEqual([ad.width, ad.height], [360, 640]);
});

const rejected = [
  ["a text file renamed .mp4", () => new File(["#EXTM3U\nhttp://example.com/a.ts\n"], "x.mp4"), 415, /isn't an MP4/],
  ["an audio-only MP4", () => clip("audio.mp4", ...tone(1), "-c:a", "aac"), 422, /no video/],
  ["a QuickTime .mov renamed .mp4", () => clip("phone.mov", ...picture("360x640", 30, 1), ...h264), 415, /isn't an MP4/],
  ["a truncated MP4", () => new File([clip("whole.mp4", ...picture("360x640", 30, 2), ...h264).slice(0, 2000)], "cut.mp4"), 422, /damaged/],
];

test("accepts fragmented MP4 and stray bytes after the video", async () => {
  const fragmented = clip("frag.mp4", ...picture("360x640", 30, 2), ...h264, "-movflags", "+frag_keyframe+empty_moov");
  assert.equal((await upload(fragmented)).width, 360);
  const padded = new File([clip("pad.mp4", ...picture("360x640", 30, 1), ...h264), "junk junk junk"], "pad.mp4");
  assert.equal((await upload(padded)).width, 360);
});

test("accepts videos of any length", async () => {
  const ad = await upload(clip("long.mp4", ...picture("64x64", 5, 600), ...h264));
  assert.equal(Math.round(ad.durationSec), 600);
});

for (const [what, make, status, message] of rejected) {
  test(`rejects ${what} and keeps nothing`, async () => {
    const before = stored().length;
    await assert.rejects(upload(make()), (err) => err.status === status && message.test(err.message));
    assert.equal(stored().length, before);
  });
}
