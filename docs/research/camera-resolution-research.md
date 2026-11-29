# Requesting maximum practical camera resolution

Research date: 2026-12-11

## Findings

“Highest supported” is best-effort, not a guarantee of the sensor’s theoretical maximum. A browser can expose track capabilities that do not correspond to a supported width/height pair, choose the closest mode, crop/scale the stream, or omit capability APIs. Always report actual stream and saved-photo dimensions rather than requested values.

### Live preview and preview-frame fallback

- `getUserMedia()` accepts width, height, frame-rate, and aspect-ratio constraints together. `ideal` values are preferences; `exact`, `min`, and `max` can make startup fail when the requested combination is unavailable. Avoid over-constraining the initial request. `getSupportedConstraints()` reports recognized constraint names, not camera-specific modes.
- Prefer `resizeMode: { ideal: "none" }` where supported to ask the browser not to crop or scale the selected camera mode.
- Camera-specific `MediaStreamTrack.getCapabilities()` and `getSettings()` require a track, so the app cannot query a camera's maximum before acquiring a stream. Capability ranges do not describe interactions such as maximum resolution at a specific frame rate or valid width/height pairs.
- `applyConstraints()` is the standards-based way to change a live video track, but it can reconfigure preview, reject an unavailable combination, and replaces the active constraint set (unspecified constraints revert to defaults). This app's previous post-`getUserMedia()` call, before preview playback, correlated with front-camera quality remaining unavailable. Do not apply it unconditionally; verify actual `getSettings()` and `video.videoWidth`/`video.videoHeight` after any future experiment.
- A canvas fallback captures only the current video frame at the actual `videoWidth × videoHeight`; it cannot recover detail absent from that frame. `ImageCapture.grabFrame()` has the same preview-frame limitation, unlike `takePhoto()`'s still-photo pipeline. `takePhoto()` can temporarily stop/reconfigure the device; serialize captures rather than retrying rapidly.

### Native still capture

- Feature-detect `ImageCapture`, `getPhotoCapabilities()`, and `takePhoto()` at runtime; API presence does not guarantee useful capabilities or a successful capture for a specific camera.
- `getPhotoCapabilities()` requires a live track and returns separate `imageWidth` and `imageHeight` ranges. The Image Capture spec deliberately separates these ranges for privacy and best-effort hardware selection; it does not expose a list of valid width/height pairs. Do not treat `{ width.max, height.max }` as proof that pair is a native mode.
- `takePhoto({ imageWidth, imageHeight })` requests desired dimensions; for discrete settings, the user agent must select the closest supported value. If the requested maxima fail, retry default `takePhoto()` before falling back to the video frame.
- Decode the returned `Blob` and report its actual pixel dimensions. Capability ranges and requested dimensions are not evidence of the produced image size.
- Preserve the returned JPEG instead of drawing and re-encoding a full-resolution copy. Reuse the decoded bitmap for dimension reporting and saved-image quality analysis when possible.

## Implementation in Annotarama

`src/hooks/use-camera.ts` requests 3840×2160 ideals with `resizeMode: none` during initial stream negotiation; it does not renegotiate the running preview. Native still capture asks for the maxima reported by `getPhotoCapabilities()` and retries default `takePhoto()` if those settings fail. It keeps the original JPEG, decodes it for actual dimensions, and shares that decoded bitmap with saved-photo quality analysis. The canvas fallback remains available at the negotiated preview dimensions. `CapturedPhoto.width` and `.height` report achieved resolution, not requested values.

This is best-effort, not a guarantee of sensor maximum or identical resolution across browsers. On browsers without a usable `ImageCapture.takePhoto()`, the 3840×2160 ideal is only a preference and the canvas fallback is bounded by the negotiated preview. Do not claim that path reaches the device maximum. A runtime capability-based `applyConstraints()` experiment or stopping/reacquiring the selected camera with new ideals could target a higher fallback mode, but both require front/rear device testing; neither exposes a guaranteed maximum pair or promises a higher still-photo mode.

## Browser support and recommendation

MDN's browser-compatibility data lists `ImageCapture` / `getPhotoCapabilities()` in Chrome 59+ (including Chrome Android) and Safari 18.4+ (iOS Safari mirrors Safari). Chrome 59's `takePhoto()` support is partial; Chrome 60+ supports its settings parameter. Firefox does not list `getPhotoCapabilities()` support. Feature-detect each method because browser support does not guarantee a camera exposes photo capabilities.

There is no standard pre-stream API for a camera's maximum, and no broadly available separate still-resolution query except `ImageCapture`. Keep the no-renegotiation startup path as current safe default. For supported native still capture, request the photo maxima, fall back to default `takePhoto()`, then use the decoded blob dimensions as truth. For preview-only fallback, keep the 3840×2160 ideal and record actual dimensions; if a higher fallback resolution is required, benchmark a guarded `applyConstraints()` or stop/reacquire strategy on front and rear cameras before shipping.

## Main-thread jank and camera lifecycle

- `applyConstraints()` returns a promise; the W3C algorithm runs in parallel and asks the user agent to select/apply new track settings. It is not a synchronous JavaScript pixel loop, but can still reconfigure the source and interrupt frames. A stalled quality sampler does not by itself prove main-thread blocking. [W3C algorithm](https://www.w3.org/TR/mediacapture-streams/#dom-mediastreamtrack-applyconstraints).
- The app's `src/lib/live-quality-sampler.ts` still samples on the main thread every 200 ms: draw a 320×240 frame, read pixels, calculate sharpness/lighting/motion. Captured-photo analysis is in a worker, but live analysis is not. This is a profiling candidate, not yet proven cause of the reported 584 ms INP.
- [`PerformanceEventTiming`](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceEventTiming) separates input delay (`processingStart - startTime`) from event-handler time (`processingEnd - processingStart`); `duration` runs from event start to next paint. [`PerformanceLongTaskTiming`](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming) reports UI-thread tasks ≥50 ms, but has limited/non-standard support. Record these around the capture interaction and also sample video-frame `mediaTime`/track `mute` state: high event delay/handler time points to main-thread work; stopped media time without long tasks points to camera/track lifecycle. INP 584 ms alone does not identify its cause. See [web.dev's INP diagnosis guide](https://web.dev/articles/optimize-inp).
- [`MediaStreamTrackProcessor`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor) can feed `VideoFrame`s to a worker, but MDN marks it limited availability and warns that browsers expose it in different global contexts; it is not a portable Chrome Android + iOS Safari fix.
- `src/hooks/use-camera.ts` owns one stream, guards late `getUserMedia()` results, attaches `srcObject`, awaits `play()`, and stops tracks on release. After native `takePhoto()`, it releases the stream; retake reacquires it. It handles `ended`, but not explicit `mute`/`unmute` events. W3C says `takePhoto()` may temporarily stop/reconfigure the device and should fire `mute`/`unmute`; reacquisition is a lifecycle/latency tradeoff, not a main-thread fix. [W3C `takePhoto()`](https://www.w3.org/TR/image-capture/#takephoto).
- Library review found no hidden max-resolution mechanism: [`react-webcam`](https://github.com/mozmorris/react-webcam/blob/master/src/react-webcam.tsx) passes `videoConstraints` to `getUserMedia()`, stops/reopens streams when constraints props change, and captures screenshots from the video canvas. [`@zxing/browser`](https://github.com/zxing-js/browser/blob/master/src/readers/BrowserCodeReader.ts) stops tracks on cleanup and exposes `track.applyConstraints()` / `getSettings()` directly. [MediaPipe camera_utils](https://unpkg.com/@mediapipe/camera_utils/camera_utils.js) waits for metadata/playback and schedules frame handling with `requestAnimationFrame`; it does not expose a max-resolution still path. These libraries are lifecycle wrappers, not a way around camera limits or main-thread work.
- Stack Overflow reports are anecdotal and dated: [high-resolution `getUserMedia` constraints](https://stackoverflow.com/questions/34789761/instruct-getusermedia-to-use-best-available-camera-resolution) advises requesting a high target and accepting the closest mode; [iPad native vs. `getUserMedia` resolution](https://stackoverflow.com/questions/52900311/why-the-difference-in-native-camera-resolution-vs-getusermedia-on-ipad-ios) recommends `ImageCapture` for stills; [facing-mode change report](https://stackoverflow.com/questions/61649343/switching-facingmode-with-applyconstraints-not-currently-supported-media-stream) notes that changing cameras may require a new `getUserMedia()` stream. These reports do not establish a cause for this app's INP or front-camera stall.

## EGO profile (production build)

Chrome on macOS using FaceTime HD camera; mobile emulation 390×844, DPR 3, touch, 4× CPU throttle. This is not Android/iOS hardware.

- **Live preview baseline:** 3 s, 90 video-frame callbacks, maximum sampled gap 50 ms, no ≥50 ms long tasks.
- **Fallback capture (ImageCapture disabled):** 1080×1920 JPEG, 199.6 kB; click-to-review 186 ms. Event Timing 88 ms (0.5 ms input delay, 16.8 ms handler, 70.7 ms presentation); no ≥50 ms long task.
- **Native `ImageCapture` capture:** 1552×1552 JPEG, 173.6 kB; click-to-review 3422 ms. Stage timing: `getPhotoCapabilities()` 54 ms, `takePhoto()` 3239 ms, `createImageBitmap()` 13 ms. Event Timing 104 ms (0.2 ms input delay, 21 ms handler, 82.8 ms presentation); no ≥50 ms long task; max video-frame gap 284 ms; no `mute`/`unmute` events observed.

**Interpretation:** reproduced long native-capture spinner and camera-frame gap, not 584 ms INP or sustained main-thread blocking. In this setup, `takePhoto()` dominates wait; frame interruption fits camera-device work, not JS pixel analysis. Fallback is substantially faster and has no long task in clean run, but outputs preview resolution and therefore trades still-photo quality. Do not replace native still capture based on this desktop-camera emulation.

**Recommendation:** don't add a camera library or reintroduce resolution renegotiation on a hunch. Repeat Event Timing, long-task, stage timing, track-event, and video-frame measurements on the affected physical device/browser. If main-thread sampling is material there, move downscaled live-frame analysis to the existing worker path; if frames stall without long tasks, address track/camera sequencing. Retaining stream after capture could reduce retake startup latency, but leaves camera active and does not fix native `takePhoto()` latency.

## Primary sources

- [W3C Media Capture and Streams — constraints](https://www.w3.org/TR/mediacapture-streams/#constraints): initial preferences, required constraints, and settings selection.
- [W3C Media Capture and Streams — capability ranges and their interaction limits](https://www.w3.org/TR/mediacapture-streams/#constrainable-interface), [`applyConstraints()`](https://www.w3.org/TR/mediacapture-streams/#dom-mediastreamtrack-applyconstraints), and [track settings](https://www.w3.org/TR/mediacapture-streams/#dom-mediastreamtrack-getsettings).
- MDN [`getUserMedia()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [`getCapabilities()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities), [`getSettings()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings), and [`applyConstraints()`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/applyConstraints).
- [W3C Image Capture — `PhotoCapabilities`](https://www.w3.org/TR/image-capture/#photocapabilities-section), [`PhotoSettings`](https://www.w3.org/TR/image-capture/#photosettings-section), [`takePhoto()`](https://www.w3.org/TR/image-capture/#dom-imagecapture-takephoto), and [`grabFrame()`](https://www.w3.org/TR/image-capture/#dom-imagecapture-grabframe).
- MDN [`ImageCapture`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture), [`getPhotoCapabilities()`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture/getPhotoCapabilities), and [`takePhoto()`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture/takePhoto).
- [MDN Browser Compatibility Data for ImageCapture](https://github.com/mdn/browser-compat-data/blob/main/api/ImageCapture.json) and [MediaStreamTrack](https://github.com/mdn/browser-compat-data/blob/main/api/MediaStreamTrack.json).
