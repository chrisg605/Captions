import { describeError, transcribeMedia } from "../transcribe.mjs";
import { adJob } from "./background.mjs";
import { sourcePath } from "./job.mjs";

export const transcriptJob = adJob(
  "transcript.json",
  (id, progress) => transcribeMedia(sourcePath(id), { onProgress: (done, total) => progress({ done, total }) }),
  describeError,
);
