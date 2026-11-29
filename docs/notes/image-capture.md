# Image capture

Code: `src/hooks/use-camera.ts`, `src/lib/worker/photo-encode.ts`.

## What we do

1. Ask the browser for the camera (back camera preferred) with an ideal size of 3840 × 2160 and `resizeMode: none`. Once the camera reports its largest supported video size, we ask for that size too. If that fails, we keep the size we already have.
2. Show a live preview.
3. On **Capture**, try a real still photo with `ImageCapture.takePhoto()`. We ask the camera for its largest still size in steps, keep the first size the camera accepts, and only then fall back to `takePhoto()` with no size (details below).
4. Decode the photo with EXIF rotation applied (`imageOrientation: "from-image"`) to learn its real width and height, and keep the camera's own JPEG bytes. The saved file is the camera's original, not a re-encoded copy. The decoded bitmap is reused for quality analysis and then closed.
5. Stop the camera and show the photo. The user can retake or continue to annotate.

## Reaching the highest practical resolution

Objective: capture the highest practical image resolution supported by the device and browser.

What the browser gives us: `ImageCapture.getPhotoCapabilities()` reports `imageWidth` and `imageHeight` as two independent ranges. A camera can accept 4032 wide and 3024 tall separately while rejecting that exact pair. So no single number is "the maximum", and `{ width.max, height.max }` is not proof that pair exists as a native mode.

What we do, in order, keeping the first accepted request:

1. `imageWidth.max` × `imageHeight.max`.
2. `imageWidth.max` × 4:3 height of that width.
3. `imageWidth.max` × 16:9 height of that width.
4. Half of the maximum pair.
5. `takePhoto()` with no size — whatever the browser picks.

Height is always clamped to `imageHeight.max`, duplicates are dropped, and the list is built at runtime from the device's own capabilities. The only hand-picked values are the shapes 4:3, 16:9 and half, because sensors and phones commonly output those; they come from practice, not from the spec.

Then the decoded photo's real dimensions are what we store and show. If the camera silently returns something smaller than we asked for, the UI reports what was actually achieved rather than what we requested.

## File size

At the same resolution our photo can be larger than the phone's own camera app produced: for example 7.5 MB here against 4.7 MB from the stock camera at the same pose and size.

That difference is encoding, not detail. The browser returns the still photo already encoded, and `takePhoto()` settings only accept width, height, fill light and red-eye — there is no quality or compression control. Chrome encodes the returned JPEG close to maximum quality with full chroma, while camera apps use their own tuned compression settings. Same pixels, more bytes.

We keep the browser's file unchanged. Re-encoding it on a canvas would make it smaller, but the photo would no longer be the camera's output: it would be decoded, resampled through canvas, and encoded again, losing a little quality every time. The assignment asks for high-quality capture, and its quality indicator wants resolution and file size to be shown, not minimised, so we keep the file the camera produced and show its real size.

The cost is storage and transfer size, not visible quality. It stays acceptable because photos live in a local draft store that is cleaned up after 30 days, and nothing is uploaded. If storage ever became a constraint, the safe lever is a single off-thread re-encode at a high quality (0.92–0.95), not dropping resolution.

Our quality thresholds do not punish this: resolution and byte-size checks only warn when a photo is too *small* (under 100 KB suggests a thumbnail, not a photo).

## Trade-offs

- Nothing here renegotiates the running video track. Renegotiation was the suspected cause of the earlier front-camera stall, so the ladder only touches the still-photo request; the preview never restarts, and no jank is added to the tap.
- A rejected step costs one extra camera round trip. With four steps worst case it is a slower capture, not a frozen screen.
- Browsers without a usable `ImageCapture.takePhoto()` cannot be pushed past the preview resolution they negotiated. The 3840 × 2160 ideal in step 1 is only a preference there, so we do not claim device maximum on that path.
- iOS Safari is the main such browser: its `ImageCapture` blob path fails, so photos there stay at the preview resolution.
- Keeping the camera's original JPEG means no quality loss and no main-thread encode, at the cost of larger files and no control over compression quality.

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
