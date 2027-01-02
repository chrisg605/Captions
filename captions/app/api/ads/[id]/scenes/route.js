import { adExists } from "@/lib/analysis/job.mjs";
import { sceneJob } from "@/lib/analysis/scenes.mjs";

const notFound = (error) => Response.json({ error }, { status: 404 });

export async function POST(request, { params }) {
  const { id } = await params;
  if (!(await adExists(id))) return notFound("Ad not found.");
  return Response.json(await sceneJob.start(id), { status: 202 });
}

export async function GET(request, { params }) {
  const { id } = await params;
  const scenes = (await adExists(id)) ? await sceneJob.read(id) : null;
  return scenes ? Response.json(scenes) : notFound("No scenes yet.");
}
