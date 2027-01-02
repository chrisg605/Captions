// try scene detection on any video: node scripts/scenes.mjs path/to/video.mp4
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describeSceneError, detectScenes } from "../lib/scenes.mjs";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {} // that file doesn't exist
}

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/scenes.mjs <video file>");
  process.exit(1);
}

try {
  const folder = `${input}.scenes`;
  const result = await detectScenes(input, folder);
  await writeFile(path.join(folder, "scenes.json"), JSON.stringify(result, null, 2));
  for (const s of result.scenes) {
    const times = `${s.start.toFixed(2).padStart(8)} - ${s.end.toFixed(2).padEnd(8)} ${s.duration.toFixed(2).padStart(6)} s`;
    console.log(`${String(s.number).padStart(3)}  ${times}  ${s.transitionIn ?? ""}`);
  }
  console.log(`\nSaved thumbnails and scenes.json in ${folder}/`);
} catch (err) {
  console.error(describeSceneError(err));
  process.exit(1);
}
