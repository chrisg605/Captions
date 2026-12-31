import { stat } from "node:fs/promises";
import { isAdId, sourcePath } from "@/lib/analysis/job.mjs";
import { readTranscript, startTranscript } from "@/lib/analysis/transcript.mjs";
import { toVtt } from "@/lib/vtt.mjs";

const notFound = (error) => Response.json({ error }, { status: 404 });
const adExists = async (id) => isAdId(id) && Boolean(await stat(sourcePath(id)).catch(() => null));

export async function POST(request, { params }) {
  const { id } = await params;
  if (!(await adExists(id))) return notFound("Ad not found.");
  return Response.json(await startTranscript(id), { status: 202 });
}

export async function GET(request, { params }) {
  const { id } = await params;
  const transcript = (await adExists(id)) ? await readTranscript(id) : null;
  if (!transcript) return notFound("No transcript yet.");
  if (new URL(request.url).searchParams.get("format") === "vtt" && transcript.status === "done") {
    return new Response(toVtt(transcript.segments), { headers: { "Content-Type": "text/vtt; charset=utf-8" } });
  }
  return Response.json(transcript);
}
