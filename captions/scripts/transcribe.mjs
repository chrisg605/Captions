// try the pipeline on any file: node scripts/transcribe.mjs path/to/video.mp4
import { writeFile } from "node:fs/promises";
import { describeError, transcribeMedia } from "../lib/transcribe.mjs";
import { toVtt } from "../lib/vtt.mjs";

for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {} // that file doesn't exist
}

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/transcribe.mjs <audio or video file>");
  process.exit(1);
}

try {
  const transcript = await transcribeMedia(input);
  for (const s of transcript.segments) console.log(`${s.start.toFixed(2).padStart(8)} - ${s.end.toFixed(2).padEnd(8)} ${s.text}`);
  await writeFile(`${input}.transcript.json`, JSON.stringify(transcript, null, 2));
  await writeFile(`${input}.vtt`, toVtt(transcript.segments));
  console.log(`\nAPI calls: ${transcript.apiCalls}. Saved ${input}.transcript.json and ${input}.vtt`);
} catch (err) {
  console.error(describeError(err));
  process.exit(1);
}
