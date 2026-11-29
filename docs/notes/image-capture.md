# Image capture

Code: `src/hooks/use-camera.ts` (state and orchestration), `src/lib/camera/camera-stream.ts` (acquisition and teardown), `src/lib/camera/capture-photo.ts` (native still capture, canvas fallback, JPEG encoding), `src/lib/camera/camera-torch.ts` (torch capabilities and constraints), `src/lib/worker/photo-encode.ts`.

## What we do

1. Ask the browser for the camera (back camera preferred) with an ideal size of 3840 × 2160 and `resizeMode: none`. Keep the browser-selected mode; do not renegotiate the live track.
2. Show a live preview.
3. On **Capture**, try a real still photo with `ImageCapture.takePhoto()`. Request the advertised maximum width/height pair once; if the browser rejects that pair, use its default still-photo mode. Never guess a smaller aspect ratio: a guessed 16:9 setting cropped height from 4:3 cameras.
4. Decode the photo with EXIF rotation applied (`imageOrientation: "from-image"`) to learn its real width and height, and keep the camera's own JPEG bytes. The saved file is the camera's original, not a re-encoded copy. The decoded bitmap is reused for quality analysis and then closed.
5. Stop the camera and show the photo. The user can retake or continue to annotate.

## Reaching the highest practical resolution

Objective: capture the highest practical image resolution supported by the device and browser.

What the browser gives us: `ImageCapture.getPhotoCapabilities()` reports `imageWidth` and `imageHeight` as two independent ranges. A camera can accept 4032 wide and 3024 tall separately while rejecting that exact pair. So no single number is "the maximum", and `{ width.max, height.max }` is not proof that pair exists as a native mode.

We request `imageWidth.max` × `imageHeight.max` once. Those independent maxima may not form a valid pair; if rejected, default `takePhoto()` lets the camera choose its native mode. Do not try guessed 4:3, 16:9, or half-size pairs: an accepted guessed ratio can crop sensor content. The returned photo is decoded with EXIF orientation applied, and its actual dimensions are stored and shown.

### Why favor native still capture

This is the best effort toward the objective: the highest practical image resolution supported by the device and browser. A native still can exceed the negotiated video-stream resolution, and we keep the camera's returned JPEG without resizing or re-encoding it. The browser does not expose a complete list of valid still modes, so we cannot promise the sensor's theoretical maximum; we report the actual dimensions returned.

Capturing the live preview instead would preserve its exact frame but cap resolution at the negotiated video stream. We favor native still resolution over exact preview matching. On narrow layouts, the live `<video>` uses `object-fit: cover` and may visually crop edges to fill the viewfinder; desktop uses `object-fit: contain`. This CSS crop is display-only: captured-photo review uses `object-fit: contain` and shows the full decoded photo. Native stills can independently use a different aspect ratio or field of view, so the actual photo may include more or less scene than the preview. Users can inspect the still before continuing to annotation.

## File size

At the same resolution our photo can be larger than the phone's own camera app produced: for example 7.5 MB here against 4.7 MB from the stock camera at the same pose and size.

That difference is encoding, not detail. The browser returns the still photo already encoded, and `takePhoto()` settings only accept width, height, fill light and red-eye — there is no quality or compression control. Chrome encodes the returned JPEG close to maximum quality with full chroma, while camera apps use their own tuned compression settings. Same pixels, more bytes.

We keep the browser's file unchanged. Re-encoding it on a canvas would make it smaller, but the photo would no longer be the camera's output: it would be decoded, resampled through canvas, and encoded again, losing a little quality every time. The assignment asks for high-quality capture, and its quality indicator wants resolution and file size to be shown, not minimised, so we keep the file the camera produced and show its real size.

The cost is storage and transfer size, not visible quality. It stays acceptable because photos live in a local draft store that is cleaned up after 30 days, and nothing is uploaded. If storage ever became a constraint, the safe lever is a single off-thread re-encode at a high quality (0.92–0.95), not dropping resolution.

Our quality thresholds do not punish this: resolution and byte-size checks only warn when a photo is too *small* (under 100 KB suggests a thumbnail, not a photo).

## Trade-offs

- Nothing here renegotiates the running video track. Renegotiation was the suspected cause of the earlier front-camera stall, so the still-photo request does not restart the preview. A rejected maximum pair adds one camera round trip; native capture latency still depends on the device.
- Browsers without a usable `ImageCapture.takePhoto()` cannot be pushed past the preview resolution they negotiated. The 3840 × 2160 ideal in step 1 is only a preference there, so we do not claim device maximum on that path.
- iOS Safari is the main such browser: its `ImageCapture` blob path fails, so photos there stay at the preview resolution.
- Keeping the camera's original JPEG means no quality loss and no main-thread encode, at the cost of larger files and no control over compression quality.

## Fallback

If `ImageCapture` is missing, or the still-photo path fails, we draw the current preview frame onto a canvas and encode that instead. It works in more browsers but can be lower resolution than a still photo. Safari waits about one second after priming video-to-canvas before drawing; WebKit can otherwise return a stale or blank canvas image.

If the browser blocks canvas reading or encoding, the user sees an error message and stays on the live preview.

## Other behaviour

- JPEG encoding runs in a web worker when `OffscreenCanvas` is available. If it is not, or the worker fails, encoding runs on the main thread.
- Capture is refused until the preview has a real frame size ("Wait for the camera preview").
- If the camera is stopped by the system (the track ends, e.g. app in background or a call), we release the stream, ignore any in-flight capture result, and show "The camera was interrupted. Start it again to continue."
- Errors are mapped to plain messages: permission denied, no camera, camera busy, unsupported settings, unsupported browser. Startup errors stay visible next to retry instead of vanishing with a toast.
- Camera switching cycles through the video inputs and shows only if more than one exists. The torch button shows only if the camera reports torch support. It shows pending immediately, confirms on/off only from `getSettings().torch`, and reports unknown when the browser omits that setting; a resolved constraint alone is not proof the light changed.
- Saved width and height are the pixel size of the decoded photo, not the size we asked for.
