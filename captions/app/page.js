"use client"
import Image from "next/image";
import Link from 'next/link'
import { useActionState } from "react";






export default function Home() {
  
  
  return (
    
    <>
      <h1 className="text-red-500">CaptionX</h1>
      <p>Let us generate captions for you instantly!</p>
      <form action={"./api/"} className="my-[4vh] mx-[4vw] bg-zinc-200 flex flex-col items-center" method="POST">
        <h1>Upload File</h1>
        <div>
          <input name="vid" type="file" accept="video/mp4, video/webm, video/ogg" className="h-[60vh]"></input>
        </div>
        <button type="submit">Submit</button>
      </form>
    
    </>
  );
}
