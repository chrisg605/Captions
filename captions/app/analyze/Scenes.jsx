"use client"

import { clock, JobError } from "./useAdJob";

export default function Scenes({ adId, job, onRetry, onSeek }) {
  if (job.status === "running") return <p>Finding scenes…</p>;
  if (job.status === "failed") return <JobError error={job.error} onRetry={onRetry} />;

  const url = `/api/ads/${adId}/scenes`;
  return (
    <div className="w-full max-w-3xl">
      <h2 className="font-semibold">Scenes ({job.scenes.length})</h2>
      <ol className="my-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {job.scenes.map((scene) => (
          <li key={scene.number}>
            <button onClick={() => onSeek(scene.start)} className="w-full text-left hover:bg-zinc-100">
              <img src={`${url}/${scene.thumbnail}`} alt={`Scene ${scene.number}`} className="w-full" />
              <span className="block text-sm font-semibold">
                Scene {scene.number}
                {scene.transitionIn && <span className="font-normal">, {scene.transitionIn} in</span>}
              </span>
              <span className="block text-sm tabular-nums text-zinc-600">
                {clock(scene.start)}–{clock(scene.end)} ({scene.duration.toFixed(1)} s)
              </span>
            </button>
          </li>
        ))}
      </ol>
      <a className="underline" href={url} download="ad-scenes.json">Download JSON</a>
    </div>
  );
}
