import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { Button, Input } from '../ui';

const SCAN_EVERY = 200; // ms
const SAME_CODE_AFTER = 3000; // ms before the same code counts again
const FRAME = 720; // px, enough for a printed label and quick to read

const PROBLEMS = {
  NotAllowedError: 'Camera access is blocked. Allow it in your browser settings, or type the tag below.',
  NotFoundError: 'No camera was found on this device. Type the tag below.',
  NotReadableError: 'Another app is using the camera. Close it and try again, or type the tag below.',
  Insecure: 'Browsers only allow the camera on a secure (https) address. Type the tag below.',
};

/** Reads QR codes from a video. Uses the browser's own reader, or jsQR where there is none (Safari, Firefox). */
const createReader = async () => {
  if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue;
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const scale = Math.min(1, FRAME / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data, canvas.width, canvas.height)?.data;
  };
};

/** The camera view and a box for typing a tag. `onCode` gets the text of either. */
export const Scanner = ({ onCode, busy = false }) => {
  const videoRef = useRef(null);
  const handler = useRef(onCode);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState(null);
  const [text, setText] = useState('');
  useEffect(() => { handler.current = onCode; });

  useEffect(() => {
    if (!on) return undefined;
    let stream;
    let timer;
    let stopped = false;
    let last = { code: null, at: 0 };
    const fail = (name) => { setProblem(PROBLEMS[name] ?? 'The camera could not be started. Type the tag below.'); setOn(false); };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return fail('Insecure');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const read = await createReader();
        const look = async () => {
          if (stopped) return;
          const video = videoRef.current;
          const code = video?.videoWidth ? await read(video).catch(() => null) : null;
          if (stopped) return;
          if (code && (code !== last.code || Date.now() - last.at > SAME_CODE_AFTER)) {
            navigator.vibrate?.(60);
            handler.current(code);
          }
          if (code) last = { code, at: Date.now() };
          timer = setTimeout(look, SCAN_EVERY);
        };
        look();
      } catch (error) {
        if (!stopped) fail(error.name);
      }
      return undefined;
    };
    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on]);

  const submit = (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    onCode(text.trim());
    setText('');
  };

  return (
    <div className="space-y-4">
      <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-card border border-line bg-sunken">
        {on ? (
          <>
            <video ref={videoRef} muted playsInline aria-label="Camera view" className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-[18%] rounded-card border-2 border-white/90" aria-hidden="true" />
          </>
        ) : (
          <div className="px-6 text-center">
            <p className="mb-4 text-sm text-muted">Point the camera at the QR code on the label.</p>
            <Button variant="primary" icon={Camera} onClick={() => { setProblem(null); setOn(true); }}>Start camera</Button>
          </div>
        )}
        {on && <Button size="sm" icon={CameraOff} onClick={() => setOn(false)} className="absolute bottom-3 right-3">Stop</Button>}
      </div>
      {problem && <p role="alert" className="text-sm text-warning">{problem}</p>}
      <form onSubmit={submit} className="flex items-end gap-2">
        <Input label="Or type the tag" placeholder="AF-0012" hint="The number alone works too." autoComplete="off" autoCapitalize="characters" className="min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" loading={busy} className="mb-[1.375rem]">Find</Button>
      </form>
    </div>
  );
};

export default Scanner;
