"use client"

import { clock, JobError } from "./useAdJob";

export default function Transcript({ adId, transcript, onRetry, onSeek }) {
  if (transcript.status === "running") {
    const { done, total } = transcript;
    return <p>{total ? `Transcribing: ${done} of ${total} parts done` : "Reading the audio…"}</p>;
  }
  if (transcript.status === "failed") return <JobError error={transcript.error} onRetry={onRetry} />;
  if (!transcript.segments.length) {
    return <p>{transcript.hasAudio ? "No speech found in this ad." : "This video has no audio track."}</p>;
  }

  const url = `/api/ads/${adId}/transcript`;
  return (
    <div className="w-full max-w-xl">
      <h2 className="font-semibold">Transcript</h2>
      <p className="text-sm text-zinc-600">
        {transcript.model}, timed by {transcript.timestamps === "word" ? "word" : "phrase"}
      </p>
      <ol className="my-2">
        {transcript.segments.map((segment) => (
          <li key={segment.id}>
            <button onClick={() => onSeek(segment.start)} className="w-full text-left hover:bg-zinc-100">
              <span className="mr-2 text-sm tabular-nums text-zinc-500">
                {clock(segment.start)}–{clock(segment.end)}
              </span>
              {segment.text}
            </button>
          </li>
        ))}
      </ol>
      <p className="flex gap-4">
        <a className="underline" href={`${url}?format=vtt`} download="ad.vtt">Download VTT</a>
        <a className="underline" href={url} download="ad-transcript.json">Download JSON</a>
      </p>
    </div>
  );
}
