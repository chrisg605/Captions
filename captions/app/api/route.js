import fs from "fs"
import OpenAI from "openai";

export async function POST(req) {
  const formData = await req.formData();
  const file = formData.get("vid");
  const openai = new OpenAI({
  apiKey: "API_KEY"
}

  );
  
  const transcription = await openai.audio.transcriptions.create({
    file: fs.createReadStream("app/travis.mp3"),
    model: "gpt-4o-transcribe",
  });
  
  console.log(transcription.text);
  return Response.json({ file })
}