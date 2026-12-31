import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describeError, transcribeMedia } from "@/lib/transcribe.mjs";
import { toVtt } from "@/lib/vtt.mjs";

// the request body is the audio or video file itself, so there is no size limit
export async function POST(request) {
  const dir = await mkdtemp(path.join(tmpdir(), "captions-"));
  const input = path.join(dir, "upload");
  const cleanUp = () => rm(dir, { recursive: true, force: true });
  const reject = async (message) => {
    await cleanUp();
    return new Response(message, { status: 400 });
  };

  try {
    if (request.body) await writeFile(input, request.body);
  } catch {
    return reject("The upload didn't arrive in one piece. Please try again.");
  }
  if (!(await stat(input).catch(() => null))?.size) return reject("Choose an audio or video file.");

  // long files take minutes, so blank lines go out meanwhile to stop the browser giving up
  const encoder = new TextEncoder();
  let beat;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (text) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {} // the browser has gone away
      };
      beat = setInterval(() => send("\n"), 15_000);
      try {
        const { segments, hasAudio } = await transcribeMedia(input);
        if (segments.length) send(toVtt(segments));
        else send(hasAudio ? "No speech found in that file." : "That file has no audio track.");
      } catch (err) {
        console.error("Captioning failed:", err);
        send(describeError(err));
      } finally {
        clearInterval(beat);
        await cleanUp();
        try {
          controller.close();
        } catch {}
      }
    },
    cancel() {
      clearInterval(beat);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}
