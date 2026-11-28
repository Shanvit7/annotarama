# Image capture

Code: `src/hooks/use-camera.ts`, `src/lib/worker/photo-encode.ts`.

## What we do

1. Ask the browser for the camera (back camera preferred) with an ideal size of 3840 × 2160 and `resizeMode: none`. Once the camera reports its largest supported video size, we ask for that size too. If that fails, we keep the size we already have.
2. Show a live preview.
3. On **Capture**, try a real still photo with `ImageCapture.takePhoto()`. We read the camera's maximum photo size and request it. If that request fails, we call `takePhoto()` with no size.
4. Decode the photo with EXIF rotation applied (`imageOrientation: "from-image"`), draw it to a canvas, and re-encode it as JPEG at quality 0.92. This means the saved file is a re-encoded copy, not the camera's original file.
5. Stop the camera and show the photo. The user can retake or continue to annotate.

## Fallback

If `ImageCapture` is missing, or the still-photo path fails, we draw the current preview frame onto a canvas and encode that instead. It works in more browsers but can be lower resolution than a still photo.

If the browser blocks canvas reading or encoding, the user sees an error message and stays on the live preview.

## Other behaviour

- JPEG encoding runs in a web worker when `OffscreenCanvas` is available. If it is not, or the worker fails, encoding runs on the main thread.
- Capture is refused until the preview has a real frame size ("Wait for the camera preview").
- If the camera is stopped by the system (the track ends, e.g. app in background or a call), we release the stream and show "The camera was interrupted. Start it again to continue."
- Errors are mapped to plain messages: permission denied, no camera, camera busy, unsupported settings, unsupported browser.
- Camera switching cycles through the video inputs and shows only if more than one exists. The torch button shows only if the camera reports torch support.
- Saved width and height are the pixel size of the decoded photo, not the size we asked for.
