import { createAd } from "@/lib/analysis/job.mjs";
import { UploadError } from "@/lib/analysis/probe.mjs";

const fail = (error, status) => Response.json({ error }, { status });

// the request body is the file itself and goes straight to disk, so there is no size limit
export async function POST(request) {
  const name = request.headers.get("x-file-name") || "";
  if (!request.body) return fail("Choose a video file to upload.", 400);
  if (request.headers.get("content-type") !== "video/mp4" && !name.toLowerCase().endsWith(".mp4")) {
    return fail("Only MP4 videos are supported.", 415);
  }

  try {
    return Response.json(await createAd(decodeURIComponent(name) || "upload.mp4", request.body), { status: 201 });
  } catch (err) {
    if (err instanceof UploadError) return fail(err.message, err.status);
    console.error("Ad upload failed:", err);
    return fail("Something went wrong while saving or reading the video.", 500);
  }
}
