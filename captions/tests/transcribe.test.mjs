import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describeError, transcribeMedia } from "../lib/transcribe.mjs";
import { toVtt } from "../lib/vtt.mjs";

// a stand-in for OpenAI, so the tests are free and can make calls fail on demand
let requests = [];
let failures = [];
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    const seconds = body.readUInt32LE(body.indexOf("RIFF") + 40) / 32000;
    const words = body.includes("verbose_json");
    requests.push({ seconds, words });
    const fail = failures.shift();
    if (fail) {
      res.writeHead(fail, { "content-type": "application/json", "retry-after-ms": "10" });
      return res.end(JSON.stringify({ error: { message: "nope" } }));
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(words
      ? { text: "hello there", language: "english", words: [{ word: "hello", start: 0.2, end: 0.5 }, { word: "there", start: 0.6, end: 0.9 }] }
      : { text: `clip of ${seconds.toFixed(0)} seconds`, languages: [{ code: "en" }] }));
  });
});

const tmp = mkdtempSync(path.join(tmpdir(), "captionx-"));
before(async () => {
  await new Promise((resolve) => server.listen(0, resolve));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${server.address().port}/v1`;
  process.env.OPENAI_API_KEY = "test";
  process.env.DATA_DIR = path.join(tmp, "data");
});
beforeEach(() => {
  requests = [];
  failures = [];
  delete process.env.TRANSCRIBE_MODEL;
});
after(() => {
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

function media(name, ...args) {
  const file = path.join(tmp, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
  return file;
}
// tones stand in for sentences: they play during each [from, to] window, over an optional quiet "music" tone
const speech = (windows, seconds, { pitch = 440, music = 0 } = {}) => [
  "-f", "lavfi", "-i",
  `aevalsrc='0.3*sin(2*PI*${pitch}*t)*(${windows.map(([a, b]) => `between(t,${a},${b})`).join("+")})+${music}*sin(2*PI*220*t)':s=16000:d=${seconds}`,
];
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.1, `${actual} should be near ${expected}`);
const times = (transcript, windows) => {
  assert.equal(transcript.segments.length, windows.length);
  transcript.segments.forEach((s, i) => {
    near(s.start, windows[i][0]);
    near(s.end, windows[i][1]);
  });
};

const ad = [[0.5, 2], [3, 4.5], [5.5, 6.3]];

test("cuts at pauses, keeps the times and stores a structured result", async () => {
  const video = media("ad.mp4", "-f", "lavfi", "-i", "testsrc2=size=180x320:rate=25:duration=7", ...speech(ad, 7), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest");
  const transcript = await transcribeMedia(video);
  times(transcript, ad);
  assert.equal(requests.length, 3);
  assert.equal(transcript.model, "gpt-transcribe");
  assert.equal(transcript.language, "en");
  assert.equal(transcript.timestamps, "segment");
  assert.equal(transcript.words, null);
  assert.equal(transcript.text.split("clip of").length - 1, 3);

  const again = await transcribeMedia(video);
  assert.equal(requests.length, 3, "the same audio must not be sent twice");
  assert.equal(again.apiCalls, 0);
});

test("finds the pauses under background music", async () => {
  times(await transcribeMedia(media("music.wav", ...speech(ad, 8, { pitch: 500, music: 0.03 }))), ad);
});

test("after a failure, a retry only sends what is still missing", async () => {
  const file = media("fail.wav", ...speech(ad, 7, { pitch: 600 }));
  failures = [400];
  await assert.rejects(transcribeMedia(file), (err) => /OpenAI returned an error: 400 nope/.test(describeError(err)));
  requests = [];
  times(await transcribeMedia(file), ad);
  assert.equal(requests.length, 1);
});

test("rate limits are retried automatically", async () => {
  failures = [429];
  times(await transcribeMedia(media("busy.wav", ...speech(ad, 7, { pitch: 700 }))), ad);
  assert.equal(requests.length, 4);
});

test("silence and missing audio cost nothing", async () => {
  const silent = await transcribeMedia(media("silent.wav", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "5"));
  const mute = await transcribeMedia(media("mute.mp4", "-f", "lavfi", "-i", "testsrc2=size=64x64:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p"));
  assert.deepEqual([silent.segments, silent.hasAudio, mute.segments, mute.hasAudio, requests.length], [[], true, [], false, 0]);
});

test("long speech without pauses is still split into short pieces", async () => {
  const transcript = await transcribeMedia(media("long.wav", ...speech([[0, 30]], 30, { pitch: 800 })));
  assert.ok(transcript.segments.length >= 4);
  assert.ok(transcript.segments.every((s) => s.end - s.start <= 8.01));
  near(transcript.segments.at(-1).end, 30);
});

test("times match the video when the soundtrack starts late", async () => {
  const video = media("late.mp4", "-f", "lavfi", "-i", "testsrc2=size=64x64:duration=6", "-itsoffset", "2", ...speech([[0, 1.5]], 1.5, { pitch: 900 }), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac");
  times(await transcribeMedia(video), [[2, 3.5]]);
});

test("word times are kept when the model provides them", async () => {
  process.env.TRANSCRIBE_MODEL = "whisper-1";
  const transcript = await transcribeMedia(media("words.wav", ...speech([[1, 3]], 4, { pitch: 1000 })));
  assert.equal(transcript.timestamps, "word");
  near(transcript.words[0].start, 1.0); // 0.2 s into a piece that begins 0.2 s early
  near(transcript.words[1].end, 1.7);
});

test("won't follow a file list disguised as an upload", async () => {
  media("secret.wav", ...speech([[0, 1]], 1));
  // without the format list in audio.mjs, FFmpeg would read secret.wav through this
  const disguised = path.join(tmp, "upload");
  writeFileSync(disguised, "ffconcat version 1.0\nfile secret.wav\n");
  await assert.rejects(transcribeMedia(disguised), /Couldn't read any audio/);
  assert.equal(requests.length, 0);
});

test("writes standard subtitle timestamps", () => {
  assert.equal(toVtt([{ start: 3661.5, end: 3662, text: "A < B & C" }]), "WEBVTT\n\n01:01:01.500 --> 01:01:02.000\nA &lt; B &amp; C\n");
});
