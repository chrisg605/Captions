"use client"

import { useEffect, useState } from "react";

const clock = (seconds) => {
  const tenths = Math.round(seconds * 10) / 10;
  return `${Math.floor(tenths / 60)}:${(tenths % 60).toFixed(1).padStart(4, "0")}`;
};

// starts the transcription for an ad (or picks up a finished one) and follows it until it's done
export function useTranscript(adId) {
  const [transcript, setTranscript] = useState({ status: "running" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    const url = `/api/ads/${adId}/transcript`;
    async function follow() {
      let data = await (await fetch(url, { method: "POST" })).json();
      while (!stopped && data.status === "running") {
        setTranscript(data);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        data = await (await fetch(url)).json();
      }
      if (!stopped) setTranscript(data.status ? data : { status: "failed", error: data.error || "Transcription failed." });
    }
    follow().catch(() => !stopped && setTranscript({ status: "failed", error: "Lost contact with the server." }));
    return () => {
      stopped = true;
    };
  }, [adId, attempt]);

  function retry() {
    setTranscript({ status: "running" });
    setAttempt((n) => n + 1);
  }
  return [transcript, retry];
}

export default function Transcript({ adId, transcript, onRetry, onSeek }) {
  if (transcript.status === "running") {
    const { done, total } = transcript;
    return <p>{total ? `Transcribing: ${done} of ${total} parts done` : "Reading the audio…"}</p>;
  }
  if (transcript.status === "failed") {
    return (
      <div className="flex flex-col items-center gap-2">
        <p role="alert" className="text-center text-red-600">{transcript.error}</p>
        <button onClick={onRetry} className="text-white bg-red-500 ring-1 ring-black">Try again</button>
      </div>
    );
  }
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
