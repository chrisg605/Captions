import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { probeVideo } from "./probe.mjs";

const adDir = (id) => path.join(process.env.DATA_DIR || "data", "ads", id);

export const isAdId = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
export const sourcePath = (id) => path.join(adDir(id), "source.mp4");

// stores the upload under a new id (never the user's filename) and removes it if it isn't usable
export async function createAd(file) {
  const id = randomUUID();
  await mkdir(adDir(id), { recursive: true });
  try {
    await writeFile(sourcePath(id), file.stream());
    const ad = {
      id,
      name: file.name,
      sizeBytes: file.size,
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
