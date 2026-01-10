

export default function Video_returned({fileSub, fileName, fileObj}){
    return (
        <>
        <div className="flex flex-col items-center">
            <video src={fileObj} className="w-4/6" controls preload="none">
                <track
                default
                src={fileSub}
                kind="subtitles"
                srcLang="en"
                label="English"
            />
                Your browser does not support the video tag.
            </video>
        <button className="m-5 text-white ring-1 bg-red-500 ring-black"><a href={fileSub} download={`${fileName}.vtt`}>Download VTT File</a></button>
      </div>
        </>
    )

}


