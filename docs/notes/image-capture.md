# Image capture

**Implementation:** `src/hooks/use-camera.ts` manages capture state. `src/lib/camera/camera-stream.ts` acquires and releases the stream; `src/lib/camera/capture-photo.ts` captures and encodes photos; `src/lib/camera/camera-torch.ts` handles torch support. JPEG encoding lives in `src/lib/worker/photo-encode.ts`.

## Capture flow

1. Request the back camera when available, preferring 3840 × 2160 with `resizeMode: none`. Keep the mode the browser selects; do not renegotiate the live stream.
2. Show the preview. Capture is available once the video has a frame.
3. On **Capture**, try `ImageCapture.takePhoto()`. Request the advertised maximum width and height once. If the camera rejects that pair, retry with its default still-photo settings.
4. Decode the returned JPEG with EXIF orientation applied to read its actual dimensions. Keep the original JPEG bytes; reuse the decoded bitmap for photo-quality checks, then close it.
5. Stop the camera and show the photo. The user can retake it or continue to annotation.

## Resolution

The browser reports independent ranges for still-photo width and height; their maximum values may not form a valid camera mode. Annotarama requests that pair once, then lets the camera choose its default still mode if the request fails. It does not guess other aspect ratios, which could crop the image. The dimensions shown in review come from the decoded photo, not the requested settings.

A native still can have more detail than the live stream, but browsers do not expose every supported camera mode. We report what the camera actually returns rather than claim its sensor maximum. If native still capture is unavailable, the canvas fallback is limited to the negotiated preview resolution.

On narrow screens, `object-fit: cover` may crop the live preview to fill the viewfinder. This is display-only. Photo review uses `object-fit: contain` and shows the full image. A native still may also show a wider or narrower scene than the preview; users can review it before annotating.

## File size

The browser controls the JPEG quality of native still photos. In one comparison, a phone's photo was 7.5 MB versus 4.7 MB from its built-in camera app at the same resolution. Larger files do not necessarily mean more detail; camera apps use their own compression settings.

Annotarama keeps the camera's original JPEG rather than resizing and encoding it again. This avoids another lossy conversion and preserves the requested capture quality. Photos stay in local drafts, are not uploaded, and expire after 30 days. The quality check warns only on files smaller than 100 KB; a large file is not treated as proof of quality.

If storage becomes a problem, a single high-quality off-thread re-encode (0.92–0.95) is an option. It would trade some image fidelity for smaller files; the app does not do this today.

## Fallback and limits

If `ImageCapture` is missing or fails, capture the current preview frame to a canvas and encode it as JPEG. This works on more browsers, but its resolution cannot exceed the preview. On Safari, the app waits about one second for video to settle before drawing; without that wait, WebKit can return a stale or blank frame.

Encoding uses a web worker when `OffscreenCanvas` is available; otherwise it runs on the main thread. If the browser blocks canvas access or encoding, capture fails with a visible message and leaves the preview available.

Still-photo capture can take longer than a preview frame and may show a different field of view. A rejected maximum-size request adds another camera call. iOS Safari currently uses the preview fallback because its native still-photo blob path fails.

## Other behavior

- If the camera track ends, release the stream, ignore any capture result still in flight, and show “The camera was interrupted. Start it again to continue.”
- Camera errors have plain-language recovery messages for denied permission, missing or busy cameras, unsupported settings, and unsupported browsers.
- Camera switching appears only when more than one video input is available. Torch appears only when reported as supported; its state follows the camera's reported torch setting.
- Saved width and height describe the decoded photo, not the requested size.
