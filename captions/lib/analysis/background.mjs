import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { adDir } from "./job.mjs";

// runs slow work on an ad after the request returns, and keeps the result as JSON in the ad's folder
export function adJob(filename, work, describe) {
  const running = new Map(); // ad id -> progress
  const saved = (id) => path.join(adDir(id), filename);

  async function read(id) {
    if (running.has(id)) return { status: "running", ...running.get(id) };
    return readFile(saved(id), "utf8").then(JSON.parse).catch(() => null);
  }

  async function finish(id) {
    let result;
    try {
      result = { status: "done", ...(await work(id, (progress) => running.set(id, progress))) };
    } catch (err) {
      console.error(`${filename} for ad ${id} failed:`, err);
      result = { status: "failed", error: describe(err) };
    }
    await writeFile(saved(id), JSON.stringify(result, null, 2)).catch(console.error);
    running.delete(id);
  }

  async function start(id) {
    const existing = await read(id);
    if (existing?.status === "done") return existing;
    if (!running.has(id)) {
      running.set(id, {});
      finish(id); // carries on after the response is sent
    }
    return { status: "running", ...running.get(id) };
  }

  return { read, start };
}
