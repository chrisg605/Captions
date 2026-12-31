"use client"

import { useActionState} from "react";
import Video_returned from "./video";
import { useState } from 'react';
import Loading from "./loading"



export default function Home() {
  const initialState = {
  message: '',
  }
  const [fileObj, setFileObj] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [fileSub, setFileSub] = useState(null);
  async function transcribeVid(prevState, formData) {//function call after form is submitted
      const vid = formData.get('vid');
      URL.revokeObjectURL(fileObj)
      URL.revokeObjectURL(fileSub)   
      if (!vid?.size) return {captions: "no", message: "Choose an audio or video file."}
      setFileObj(URL.createObjectURL(vid));
      setFileName(vid.name)
      let text
      try {
        // the file is sent as-is so the server can stream it to disk, whatever its size
        const res = await fetch('/api', {//call the api in route.js to actually transcribe audio
          method: "POST",
          body: vid
        });
        text = (await res.text()).trim()
      } catch {
        return {captions: "no", message: "The connection to the server dropped. Try again."}
      }
      // anything that isn't a subtitle file is an error message from the server
      if (!text.startsWith("WEBVTT")) return {captions: "no", message: text || "Transcription failed."}
      const file = new File([text], "nothing.vtt")
      const file_url = URL.createObjectURL(file)
      setFileSub(file_url)
      return {captions: "yes"}
  }
  const [state, formAction, pending] = useActionState(transcribeVid, initialState)
  

  return (
    
    <>
      <h1 className="m-3 text-red-500 text-lg">CaptionX</h1>
      <p className="m-3">Let us generate captions for you instantly! (Any audio or video file)</p>
      <p className="m-3"><a href="/analyze" className="underline">Upload a reference ad</a></p>
      <form action={formAction} className="my-[3vh] mx-[4vw] bg-zinc-200 flex flex-col items-center">
        <h1>Upload File</h1>
        <div>
          <input onChange={(e) => setFileName(e.target.files[0]?.name)} name="vid" type="file" accept="audio/*,video/*" className="h-[60vh]"></input>
        </div>
       
        <button type="submit">Submit</button>
      </form>
      {pending && <Loading fileName={fileName}/>}
      {state.captions == "yes" && !pending && <Video_returned fileName={fileName} fileObj={fileObj} fileSub={fileSub}/>}
      {state.captions == "no" &&  !pending && <h1 role="alert"> {state.message}</h1>}
    
    </>
  );
}
