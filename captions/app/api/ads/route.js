import { createAd } from "@/lib/analysis/job.mjs";
import { MAX_AD_BYTES } from "@/lib/analysis/limits.mjs";
import { UploadError } from "@/lib/analysis/probe.mjs";

const fail = (error, status) => Response.json({ error }, { status });
const tooBig = () => fail(`Reference ads can be up to ${MAX_AD_BYTES / 1024 / 1024} MB.`, 413);

export async function POST(request) {
  // turn away huge bodies before reading them into memory (the extra 1 MB allows for form overhead)
  if (Number(request.headers.get("content-length")) > MAX_AD_BYTES + 1024 * 1024) return tooBig();

  let file;
  try {
    file = (await request.formData()).get("video");
  } catch {
    return fail("The upload didn't arrive in one piece. Please try again.", 400);
  }
  if (!(file instanceof File) || file.size === 0) return fail("Choose a video file to upload.", 400);
  if (file.size > MAX_AD_BYTES) return tooBig();
  if (file.type !== "video/mp4" && !file.name.toLowerCase().endsWith(".mp4")) {
    return fail("Only MP4 videos are supported.", 415);
  }

  try {
    return Response.json(await createAd(file), { status: 201 });
  } catch (err) {
    if (err instanceof UploadError) return fail(err.message, err.status);
    console.error("Ad upload failed:", err);
    return fail("Something went wrong while processing the video.", 500);
  }
}
