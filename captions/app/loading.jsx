"use client"

function Spinner({ size = 24 }) {
  return (
    <svg
      className="animate-spin text-blac ml-auto"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M12 2a10 10 0 0110 10h-4a6 6 0 00-6-6V2z"
      />
    </svg>
  );
}

export default function Loading({fileName, message = "Transcribing in Progress"}) {
    return <>
    <div className="flex flex-col min-w-2/5 absolute top-1/4 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 bg-white rounded-md p-4 space-y-4"> 
        <div className="flex min-w-full">
            <h1>{fileName}</h1>
            <Spinner />
        </div>
        <h1 className="mx-auto">{message}</h1>
        
    </div>
    </>
}