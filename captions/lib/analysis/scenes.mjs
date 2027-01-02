import path from "node:path";
import { describeSceneError, detectScenes } from "../scenes.mjs";
import { adJob } from "./background.mjs";
import { adDir, sourcePath } from "./job.mjs";

export const thumbnailDir = (id) => path.join(adDir(id), "scenes");

export const sceneJob = adJob("scenes.json", (id) => detectScenes(sourcePath(id), thumbnailDir(id)), describeSceneError);
