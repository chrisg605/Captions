import { readFile } from "node:fs/promises";
import path from "node:path";
import { isAdId } from "@/lib/analysis/job.mjs";
import { thumbnailDir } from "@/lib/analysis/scenes.mjs";

export async function GET(request, { params }) {
  const { id, name } = await params;
  // only names the service writes, so the path can't be steered elsewhere
  const valid = isAdId(id) && /^scene-\d+\.jpg$/.test(name);
  const image = valid ? await readFile(path.join(thumbnailDir(id), name)).catch(() => null) : null;
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(image, { headers: { "Content-Type": "image/jpeg" } });
}
