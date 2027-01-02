"use client"

import { useEffect, useState } from "react";

export const clock = (seconds) => {
  const tenths = Math.round(seconds * 10) / 10;
  return `${Math.floor(tenths / 60)}:${(tenths % 60).toFixed(1).padStart(4, "0")}`;
};

// starts a background job for an ad (or picks up a finished one) and follows it until it's done
export function useAdJob(url) {
  const [job, setJob] = useState({ status: "running" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    async function follow() {
      let data = await (await fetch(url, { method: "POST" })).json();
      while (!stopped && data.status === "running") {
        setJob(data);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        data = await (await fetch(url)).json();
      }
      if (!stopped) setJob(data.status ? data : { status: "failed", error: data.error || "Something went wrong." });
    }
    follow().catch(() => !stopped && setJob({ status: "failed", error: "Lost contact with the server." }));
    return () => {
      stopped = true;
    };
  }, [url, attempt]);

  function retry() {
    setJob({ status: "running" });
    setAttempt((n) => n + 1);
  }
  return [job, retry];
}

export function JobError({ error, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <p role="alert" className="text-center text-red-600">{error}</p>
      <button onClick={onRetry} className="text-white bg-red-500 ring-1 ring-black">Try again</button>
    </div>
  );
}
