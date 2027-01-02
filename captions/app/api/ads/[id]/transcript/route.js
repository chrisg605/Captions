import { adExists } from "@/lib/analysis/job.mjs";
import { transcriptJob } from "@/lib/analysis/transcript.mjs";
import { toVtt } from "@/lib/vtt.mjs";

const notFound = (error) => Response.json({ error }, { status: 404 });

export async function POST(request, { params }) {
  const { id } = await params;
  if (!(await adExists(id))) return notFound("Ad not found.");
  return Response.json(await transcriptJob.start(id), { status: 202 });
}

export async function GET(request, { params }) {
  const { id } = await params;
  const transcript = (await adExists(id)) ? await transcriptJob.read(id) : null;
  if (!transcript) return notFound("No transcript yet.");
  if (new URL(request.url).searchParams.get("format") === "vtt" && transcript.status === "done") {
    return new Response(toVtt(transcript.segments), { headers: { "Content-Type": "text/vtt; charset=utf-8" } });
  }
  return Response.json(transcript);
}
