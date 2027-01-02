import { randomUUID } from "node:crypto";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { probeVideo, UploadError } from "./probe.mjs";

export const adDir = (id) => path.join(process.env.DATA_DIR || "data", "ads", id);
export const isAdId = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
export const sourcePath = (id) => path.join(adDir(id), "source.mp4");
export const adExists = async (id) => isAdId(id) && Boolean(await stat(sourcePath(id)).catch(() => null));

// streams the upload to disk under a new id (never the user's filename) and removes it if it isn't usable
export async function createAd(name, body) {
  const id = randomUUID();
  await mkdir(adDir(id), { recursive: true });
  try {
    await writeFile(sourcePath(id), body);
    const { size } = await stat(sourcePath(id));
    if (!size) throw new UploadError("Choose a video file to upload.", 400);
    const ad = {
      id,
      name,
      sizeBytes: size,
      uploadedAt: new Date().toISOString(),
      ...(await probeVideo(sourcePath(id))),
    };
    await writeFile(path.join(adDir(id), "meta.json"), JSON.stringify(ad, null, 2));
    return ad;
  } catch (err) {
    await rm(adDir(id), { recursive: true, force: true });
    throw err;
  }
}
