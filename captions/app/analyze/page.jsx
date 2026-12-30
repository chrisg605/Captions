"use client"

import { Fragment, useActionState, useState } from "react";
import Loading from "../loading";
import { MAX_AD_BYTES, MAX_AD_SECONDS } from "@/lib/analysis/limits.mjs";

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function uploadAd(previous, formData) {
  const video = formData.get("video");
  if (!video?.size) return { error: "Choose an MP4 file first." };
  if (video.type !== "video/mp4" && !video.name.toLowerCase().endsWith(".mp4")) {
    return { error: "Only MP4 videos are supported. Export your ad as .mp4 and try again." };
  }
  if (video.size > MAX_AD_BYTES) {
    return { error: `That file is ${mb(video.size)}. The limit is ${MAX_AD_BYTES / 1024 / 1024} MB.` };
  }

  try {
    const res = await fetch("/api/ads", { method: "POST", body: formData });
    // an error page from a proxy or host won't be JSON
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.id) return { error: body.error || `Upload failed (status ${res.status}).` };
    return { ad: body };
  } catch {
    return { error: "Couldn't reach the server. Check that it's running and try again." };
  }
}

function Preview({ ad }) {
  const [canPlay, setCanPlay] = useState(true);
  const details = [
    ["Duration", `${ad.durationSec.toFixed(1)} s`],
    ["Resolution", `${ad.width} × ${ad.height}`],
    ["Frame rate", `${+ad.frameRate.toFixed(2)} fps`],
    ["File size", mb(ad.sizeBytes)],
    ["Video codec", ad.codec],
    ["Audio", ad.hasAudio ? "Yes" : "None"],
  ];

  return (
    <section className="m-3 flex flex-col items-center gap-3">
      <video
        src={`/api/ads/${ad.id}/video`}
        className="max-h-[60vh] max-w-full"
        controls
        preload="metadata"
        onError={() => setCanPlay(false)}
        onLoadedMetadata={(e) => e.currentTarget.videoWidth === 0 && setCanPlay(false)}
      />
      {!canPlay && <p role="alert">Your browser couldn't play this video (codec: {ad.codec}). The upload itself worked.</p>}
      <dl className="grid grid-cols-2 gap-x-6">
        {details.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="font-semibold">{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

export default function Analyze() {
  const [fileName, setFileName] = useState("");
  const [state, formAction, pending] = useActionState(uploadAd, {});

  return (
    <>
      <h1 className="m-3 text-red-500 text-lg">CaptionX</h1>
      <p className="m-3">Upload a reference ad: MP4, up to {MAX_AD_BYTES / 1024 / 1024} MB and {MAX_AD_SECONDS} seconds.</p>
      <p className="m-3"><a href="/" className="underline">Back to captions</a></p>
      <form action={formAction} className="my-[3vh] mx-[4vw] p-6 bg-zinc-200 flex flex-col items-center gap-3">
        <input
          type="file"
          name="video"
          accept="video/mp4,.mp4"
          aria-label="Reference ad"
          onChange={(e) => setFileName(e.target.files[0]?.name || "")}
        />
        <button type="submit" disabled={pending} className="text-white bg-red-500 ring-1 ring-black disabled:opacity-50">
          Upload ad
        </button>
      </form>
      {pending && <Loading fileName={fileName} message="Uploading and reading video" />}
      {!pending && state.error && <p role="alert" className="m-3 text-center text-red-600">{state.error}</p>}
      {!pending && state.ad && <Preview key={state.ad.id} ad={state.ad} />}
    </>
  );
}
