function stamp(seconds) {
  const ms = Math.round(seconds * 1000);
  const pad = (n, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\s*\n\s*/g, " ");

export function toVtt(segments) {
  const cues = segments.map((s) => `${stamp(s.start)} --> ${stamp(s.end)}\n${escape(s.text)}`);
  return ["WEBVTT", ...cues].join("\n\n") + "\n";
}
