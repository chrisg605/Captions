import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describeError, transcribeMedia } from "../transcribe.mjs";
import { adDir, sourcePath } from "./job.mjs";

const running = new Map(); // ad id -> progress
const savedPath = (id) => path.join(adDir(id), "transcript.json");

export async function readTranscript(id) {
  if (running.has(id)) return { status: "running", ...running.get(id) };
  return readFile(savedPath(id), "utf8").then(JSON.parse).catch(() => null);
}

export async function startTranscript(id) {
  const saved = await readTranscript(id);
  if (saved?.status === "done") return saved;
  if (!running.has(id)) {
    running.set(id, { done: 0, total: 0 });
    transcribeAd(id); // carries on after the response is sent
  }
  return { status: "running", ...running.get(id) };
}

async function transcribeAd(id) {
  let result;
  try {
    const transcript = await transcribeMedia(sourcePath(id), {
      onProgress: (done, total) => running.set(id, { done, total }),
    });
    result = { status: "done", ...transcript };
  } catch (err) {
    console.error("Transcription failed:", err);
    result = { status: "failed", error: describeError(err) };
  }
  await writeFile(savedPath(id), JSON.stringify(result, null, 2)).catch(console.error);
  running.delete(id);
}
