import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { isAdId, sourcePath } from "@/lib/analysis/job.mjs";

// serves a stored ad with Range support, which the video player needs for seeking
export async function GET(request, { params }) {
  const { id } = await params;
  const info = isAdId(id) ? await stat(sourcePath(id)).catch(() => null) : null;
  if (!info) return new Response("Not found", { status: 404 });

  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes" };
  let start = 0;
  let end = info.size - 1;
  let status = 200;

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else {
      start = Math.max(info.size - Number(range[2]), 0); // "bytes=-500" means the last 500
    }
    if (start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }

  headers["Content-Length"] = String(end - start + 1);
  return new Response(ReadableStream.from(createReadStream(sourcePath(id), { start, end })), { status, headers });
}
