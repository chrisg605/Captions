import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import OpenAI from "openai";
import { AudioError, extractAudio, findSpeech, loudness, RATE, wavClip } from "./audio.mjs";

const round = (n) => Math.round(n * 1000) / 1000;

export class TranscriptionError extends Error {}

function createClient() {
  const apiKey = process.env.OPENAI_API_KEY || process.env.API_KEY;
  if (!apiKey) throw new TranscriptionError("No OpenAI key. Add OPENAI_API_KEY (or API_KEY) to captions/.env.local.");
  return new OpenAI({ apiKey, maxRetries: 4 }); // the SDK retries rate limits and dropped connections
}

async function transcribeClip(client, wav, model) {
  // whisper-1 (gone on Feb 26, 2027) is the only OpenAI file model that returns word times
  const options = model === "whisper-1"
    ? { response_format: "verbose_json", timestamp_granularities: ["word"] }
    : { response_format: "json" };
  const file = new File([wav], "clip.wav", { type: "audio/wav" });
  const result = await client.audio.transcriptions.create({ file, model, ...options });
  return {
    text: result.text.trim(),
    words: result.words ?? null,
    language: result.languages?.[0]?.code ?? result.language ?? null,
  };
}

// runs a few calls at a time, and starts no new ones after a failure
async function inParallel(count, limit, task) {
  let next = 0;
  let failure;
  const worker = async () => {
    while (next < count && !failure) {
      try {
        await task(next++);
      } catch (err) {
        failure ??= err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, count) }, worker));
  if (failure) throw failure;
}

export async function transcribeMedia(input, { onProgress } = {}) {
  const model = process.env.TRANSCRIBE_MODEL || "gpt-transcribe";
  const cache = path.join(process.env.DATA_DIR || "data", "cache");
  await mkdir(cache, { recursive: true });
  const dir = await mkdtemp(path.join(tmpdir(), "captionx-"));

  try {
    const pcm = path.join(dir, "audio.pcm");
    const hasAudio = await extractAudio(input, pcm);
    const pieces = hasAudio ? findSpeech(await loudness(pcm)) : [];
    const duration = hasAudio ? (await stat(pcm)).size / 2 / RATE : 0;
    let client;
    let apiCalls = 0;
    let done = 0;
    const results = [];
    onProgress?.(0, pieces.length);

    await inParallel(pieces.length, 4, async (i) => {
      // a little padding so first and last sounds aren't clipped, without overlapping the neighbours
      const start = Math.max(pieces[i].start - 0.2, pieces[i - 1]?.end ?? 0);
      const end = Math.min(pieces[i].end + 0.2, pieces[i + 1]?.start ?? duration);
      const wav = await wavClip(pcm, start, end);
      // every piece is cached by its exact audio, so the same audio is never paid for twice
      const saved = path.join(cache, `${createHash("sha256").update(model).update(wav).digest("hex")}.json`);
      let result = await readFile(saved, "utf8").then(JSON.parse).catch(() => null);
      if (!result) {
        client ??= createClient();
        apiCalls++;
        result = await transcribeClip(client, wav, model);
        await writeFile(saved, JSON.stringify(result));
      }
      results[i] = { ...result, offset: start };
      onProgress?.(++done, pieces.length);
    });

    const spoken = pieces.map((piece, i) => ({ ...piece, ...results[i] })).filter((piece) => piece.text);
    const words = spoken.flatMap((piece) =>
      (piece.words ?? []).map((w) => ({ word: w.word, start: round(w.start + piece.offset), end: round(w.end + piece.offset) })),
    );
    const languages = spoken.map((piece) => piece.language).filter(Boolean);
    const count = (code) => languages.filter((l) => l === code).length;

    return {
      model,
      language: [...languages].sort((a, b) => count(b) - count(a))[0] ?? null,
      durationSec: round(duration),
      hasAudio,
      timestamps: words.length ? "word" : "segment",
      text: spoken.map((piece) => piece.text).join(" "),
      segments: spoken.map((piece, id) => ({ id, start: piece.start, end: piece.end, text: piece.text })),
      words: words.length ? words : null,
      apiCalls,
      createdAt: new Date().toISOString(),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// turns an error into something worth showing the user
export function describeError(err) {
  if (err instanceof TranscriptionError || err instanceof AudioError) return err.message;
  if (err.status === 401) return "OpenAI rejected the API key. Check the key in captions/.env.local.";
  if (err.status === 429) return "OpenAI's rate limit or your quota was hit. Check billing, wait a moment and try again.";
  if (err instanceof OpenAI.APIConnectionError) return "Couldn't reach OpenAI. Check your connection and try again.";
  if (err.status) return `OpenAI returned an error: ${err.message}`;
  return "Transcription failed. The server log has the details.";
}
