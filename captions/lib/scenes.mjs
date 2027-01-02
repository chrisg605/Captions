import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { FORMATS } from "./audio.mjs";
import { inParallel } from "./parallel.mjs";

const run = promisify(execFile);
const round = (n) => Math.round(n * 1000) / 1000;
// same restriction as audio.mjs: local media files only
const INPUT = ["-protocol_whitelist", "file", "-format_whitelist", FORMATS];

export class SceneError extends Error {}

async function runTool(program, args) {
  try {
    const { stdout } = await run(program, args, { maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (err) {
    if (err.code === "ENOENT") throw new SceneError("Install FFmpeg (sudo apt-get install -y ffmpeg), then try again.");
    throw err;
  }
}

async function videoRate(input) {
  let data;
  try {
    const args = ["-v", "error", ...INPUT, "-select_streams", "V:0", "-show_entries", "stream=avg_frame_rate,r_frame_rate", "-of", "json", input];
    data = JSON.parse(await runTool(process.env.FFPROBE_PATH || "ffprobe", args));
  } catch (err) {
    if (err instanceof SceneError) throw err;
    throw new SceneError("Couldn't read that video. The file may be damaged or not a video.");
  }
  const [video] = data.streams;
  if (!video) throw new SceneError("That file has no video track.");
  for (const text of [video.avg_frame_rate, video.r_frame_rate]) {
    const [frames, seconds] = String(text).split("/").map(Number);
    if (frames / seconds > 0) return Math.min(frames / seconds, 30);
  }
  throw new SceneError("Couldn't read that video's frame rate.");
}

async function runDetector(video) {
  const script = path.join(process.cwd(), "lib", "detect_scenes.py");
  try {
    const { stdout } = await run(process.env.PYTHON_PATH || "python3", [script, video], { maxBuffer: 64 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (err) {
    if (err.code === "ENOENT") throw new SceneError("Install Python 3, or set PYTHON_PATH to it.");
    if (/libGL/.test(err.stderr)) throw new SceneError("OpenCV needs a system library: sudo apt-get install -y libgl1");
    if (err.code === 3) throw new SceneError("Install the scene detection packages: python3 -m pip install -r requirements.txt");
    throw err;
  }
}

/**
 * Splits a video into scenes. Writes one thumbnail per scene into thumbnailDir (replacing that folder)
 * and returns each scene's start, end, duration and the transition that leads into it.
 */
export async function detectScenes(input, thumbnailDir) {
  const work = await mkdtemp(path.join(tmpdir(), "captionx-scenes-"));
  // thumbnails are built next to their final home, so a failure leaves nothing half-made
  const staging = `${thumbnailDir}.partial`;
  const ffmpegPath = process.env.FFMPEG_PATH || "ffmpeg";

  try {
    const rate = await videoRate(input);
    // a small constant-frame-rate copy: any codec works, frame numbers map exactly to times, and it's quick
    const small = path.join(work, "small.mp4");
    await runTool(ffmpegPath, [
      "-v", "error", "-nostdin", "-y", ...INPUT, "-i", input, "-map", "0:V:0",
      "-vf", `fps=${rate}:start_time=0,scale=320:-2`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", small,
    ]);
    const { fps, frames, transitions, version } = await runDetector(small);

    const edges = [0, ...transitions.map((t) => t.frame), frames];
    const scenes = edges.slice(0, -1).map((frame, i) => {
      const start = round(frame / fps);
      const end = round(edges[i + 1] / fps);
      return {
        number: i + 1,
        start,
        end,
        duration: round(end - start),
        transitionIn: i ? transitions[i - 1].type : null,
        thumbnail: `scene-${String(i + 1).padStart(3, "0")}.jpg`,
      };
    });

    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    await inParallel(scenes.length, 4, async (i) => {
      const { start, end, thumbnail } = scenes[i];
      const picture = path.join(staging, thumbnail);
      // the middle of the scene stays clear of its transitions
      await runTool(ffmpegPath, [
        "-v", "error", "-nostdin", "-y", "-ss", String((start + end) / 2), ...INPUT, "-i", input,
        "-map", "0:V:0", "-frames:v", "1", "-vf", "scale=360:-2,format=yuvj420p", "-q:v", "4", picture,
      ]);
      if (!(await stat(picture).catch(() => null))) throw new Error(`No thumbnail for scene ${i + 1}`);
    });
    await rm(thumbnailDir, { recursive: true, force: true });
    await rename(staging, thumbnailDir);

    return {
      durationSec: round(frames / fps),
      frameRate: round(fps),
      detector: `PySceneDetect ${version} + soft transition check`,
      sceneCount: scenes.length,
      scenes,
      createdAt: new Date().toISOString(),
    };
  } finally {
    await rm(work, { recursive: true, force: true });
    await rm(staging, { recursive: true, force: true });
  }
}

export function describeSceneError(err) {
  return err instanceof SceneError ? err.message : "Scene detection failed. The server log has the details.";
}
