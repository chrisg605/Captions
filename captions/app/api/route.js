
import OpenAI, {toFile} from "openai";



export async function POST(req) {
  const formData = await req.formData();
  const file = formData.get("vid");
  console.log("File size:", file.size);
  if (file.size >= 10485760){
    return new Response("file too large")
  }
  const openai = new OpenAI({
  apiKey: process.env.API_KEY
}

  );
  
  const transcription = await openai.audio.transcriptions.create({
      file: await toFile(file, 'File.ogg'),
      filename: file.name,
      model: "whisper-1",
      response_format: "vtt"
  });
  
  return new Response(transcription)
}