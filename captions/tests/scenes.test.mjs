import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { detectScenes, SceneError } from "../lib/scenes.mjs";

const tmp = mkdtempSync(path.join(tmpdir(), "captionx-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const ffmpeg = (...args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args]);
const leftovers = () => readdirSync(tmpdir()).filter((name) => name.startsWith("captionx-scenes-"));

// coloured shots stand in for an ad's scenes; xfade joins them with real soft transitions
const colors = ["red", "green", "blue", "yellow", "magenta"];
const shot = (color, seconds = 3) => ["-f", "lavfi", "-i", `color=c=${color}:s=180x320:r=30:d=${seconds}`];
const pixel = (file) => [...execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])];
const rgb = { red: [254, 0, 0], green: [0, 127, 0], blue: [0, 0, 254], yellow: [254, 254, 0], magenta: [254, 0, 254] };

test("finds cuts, dissolves, fades and wipes, with a thumbnail for each scene", async () => {
  const video = path.join(tmp, "ad.mp4");
  const join = (a, b, out, transition, offset) => `[${a}][${b}]xfade=transition=${transition}:duration=0.6:offset=${offset}[${out}];`;
  ffmpeg(
    ...colors.flatMap((c) => shot(c)),
    "-filter_complex",
    // red | cut at 3 | green | dissolve 5.4-6 | blue | fade through black 7.8-8.4 | yellow | wipe 10.2-10.8 | magenta
    "[0][1]concat=n=2,settb=1/30,fps=30[a];" + join("a", "2", "b", "fade", 5.4) + join("b", "3", "c", "fadeblack", 7.8) +
      join("c", "4", "d", "wipeleft", 10.2) + "[d]format=yuv420p",
    video,
  );

  const before = leftovers().length;
  const result = await detectScenes(video, path.join(tmp, "thumbs"));

  assert.deepEqual(result.scenes.map((s) => s.transitionIn), [null, "cut", "dissolve", "fade", "wipe"]);
  [3, 5.7, 8, 10.5].forEach((expected, i) => {
    const { start } = result.scenes[i + 1];
    assert.ok(Math.abs(start - expected) < 0.25, `scene ${i + 2} starts at ${start}, expected about ${expected}`);
  });
  for (const [i, scene] of result.scenes.entries()) {
    assert.equal(scene.end, result.scenes[i + 1]?.start ?? result.durationSec);
    assert.ok(Math.abs(scene.duration - (scene.end - scene.start)) < 0.002);
    const colour = pixel(path.join(tmp, "thumbs", scene.thumbnail));
    assert.ok(colour.every((value, k) => Math.abs(value - rgb[colors[i]][k]) < 12), `${scene.thumbnail} is ${colour}`);
  }
  assert.equal(leftovers().length, before);
  assert.equal(existsSync(path.join(tmp, "thumbs.partial")), false);
});

test("reports one scene for motion with no transitions", async () => {
  const video = path.join(tmp, "pan.mp4");
  ffmpeg("-f", "lavfi", "-i", "testsrc2=s=720x640:r=30:d=4", "-vf", "crop=360:640:x=90*t:y=0", "-pix_fmt", "yuv420p", video);
  const { scenes, durationSec } = await detectScenes(video, path.join(tmp, "pan-thumbs"));
  assert.equal(scenes.length, 1);
  assert.deepEqual([scenes[0].start, scenes[0].end], [0, durationSec]);
});

test("handles a codec and frame rate that differ from the usual", async () => {
  const video = path.join(tmp, "av1.mp4");
  ffmpeg(...shot("red", 2), ...shot("blue", 2), "-filter_complex", "concat=n=2", "-r", "60", "-c:v", "libsvtav1", video);
  const { scenes, frameRate } = await detectScenes(video, path.join(tmp, "av1-thumbs"));
  assert.equal(frameRate, 30);
  assert.equal(scenes.length, 2);
  assert.ok(Math.abs(scenes[1].start - 2) < 0.1);
});

test("fails cleanly on unusable files and leaves nothing behind", async () => {
  const broken = path.join(tmp, "broken.mp4");
  writeFileSync(broken, "not a video");
  const sound = path.join(tmp, "sound.m4a");
  ffmpeg("-f", "lavfi", "-i", "sine=d=1", sound);

  const before = leftovers().length;
  await assert.rejects(detectScenes(broken, path.join(tmp, "x")), (e) => e instanceof SceneError && /damaged/.test(e.message));
  await assert.rejects(detectScenes(sound, path.join(tmp, "x")), (e) => e instanceof SceneError && /no video/.test(e.message));
  assert.equal(leftovers().length, before);
  assert.equal(existsSync(path.join(tmp, "x")), false);
});

test("says what to do when Python is missing", async () => {
  const video = path.join(tmp, "short.mp4");
  ffmpeg(...shot("red", 1), "-pix_fmt", "yuv420p", video);
  const python = process.env.PYTHON_PATH;
  process.env.PYTHON_PATH = "/nonexistent/python";
  try {
    await assert.rejects(detectScenes(video, path.join(tmp, "y")), /Install Python 3/);
  } finally {
    if (python) process.env.PYTHON_PATH = python;
    else delete process.env.PYTHON_PATH;
  }
  assert.equal(existsSync(path.join(tmp, "y")), false);
});
