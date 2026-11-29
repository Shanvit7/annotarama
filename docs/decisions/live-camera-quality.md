# Live camera quality

Live camera checks are advisory: they never disable the shutter, capture automatically, enable the torch, or upload frames. After capture, review separately analyzes the decoded saved JPEG for sharpness and lighting, alongside its actual resolution and file size. The photo assessment does not reuse preview readings; the two images can differ in resolution, exposure, focus, and processing. Camera controls sit inside the preview; very short screens scroll the preview/quality region instead of collapsing the viewfinder. The live preview shows a four-corner center framing guide; it is a visual composition aid and does not control autofocus.

## Pipeline and experimental defaults

`useCamera` owns the stream. `useLiveImageQuality` is enabled only while preview status is `live`; its hook cancels sampling when capture completes or the camera stops. Live lighting and motion use a whole-frame sample resized to 320 px on its longest side; live sharpness uses a centered crop of up to 512 × 512 pixels from the video stream. After capture, `assessCapturedPhoto` decodes the saved blob, measures sharpness on a centered crop of up to 512 × 512 decoded image pixels, and measures lighting on a 320 px longest-side whole-frame sample. The assessment is saved with the photo draft and shown in review and annotation details; older drafts without the result show `Not checked`. Analysis failures leave capture usable and report unknown checks. The compact summary also displays decoded photo dimensions and encoded file size. On desktop and short-landscape layouts, the photo sits left of a right-side inspector, with photo details above annotations. On narrow portrait screens, the inspector follows the photo, with annotations before photo details. Sampling observes the existing video, not another camera stream.

- `requestVideoFrameCallback` with a 200 ms minimum sample interval; each callback counts as a fresh frame even if `video.currentTime` stays unchanged. Timer fallback when callbacks are unsupported or stop; it uses media time to reject duplicate frames. A watchdog marks stale results unavailable after two seconds without a sample.
- Two reusable canvases with `willReadFrequently: true`: a 320 px longest-side whole-frame sample and an unscaled center crop up to 512 × 512 video-stream pixels. Intrinsic frame aspect is preserved; neither sample is upscaled. Canvas and grayscale buffers resize only when needed.
- Luma: rounded `0.299R + 0.587G + 0.114B`. Dark pixels: luma ≤15; bright pixels: ≥240.
- Focus: population variance of the four-neighbor Laplacian over interior pixels, without clamping responses. Live and saved-photo checks use the same thresholds: Good >250, Warning 25–250, Poor <25. These lower provisional cutoffs avoid marking clean object contours poor only because they lack text-like edge density; real-device calibration remains outstanding. The live crop comes from video-stream pixels; the saved-photo crop comes from decoded still pixels, so equal thresholds do not guarantee equal scores. Too few samples: unknown.
- Lighting: mean luma good 60–195; warning 40–<60 or >195–220; poor <40 or >220. Dark/bright fractions good <0.10, warning 0.10–0.25, poor >0.25. Worst check wins. Both directions failing produces mixed-lighting advice.
- Stability: mean absolute difference of 4 × 4 grayscale block averages, corrected for frame-wide brightness change and normalized to a 200 ms interval. Averaging reduces sensor noise and small handheld jitter; exposure correction prevents uniform auto-exposure drift from looking like motion. Good <3, warning 3–8, poor >8; the first frame and sample gaps above 1,500 ms are unknown.
- Smooth raw measurements with EMA alpha 0.35. Publish the first valid reading immediately; subsequent changes require three consecutive candidate statuses. Lighting direction settles with lighting severity. Missing measurements become unknown immediately. Overall severity: poor, then warning, then unknown, then good.
- Camera/track changes, intrinsic dimension changes, orientation changes, interruptions and visibility changes reset history without dropping the native focus thresholds. Hidden documents suspend both timers and callbacks. Pixel extraction failures show unavailable without affecting capture.
- Publish only changed statuses or resolution metadata. Only the stable main message is an ARIA live region, not each sample. Guidance priority: poor before warning, then stability, lighting, focus. Torch is suggested only when supported and off.

Resolution explicitly means **preview resolution**, not still-photo resolution. Captured-photo details use the actual decoded image dimensions and encoded blob size. Preview startup requests ideal 3840×2160 dimensions with `resizeMode: none` preferred, then uses the dimensions the browser actually provides. Do not call `applyConstraints()` after `getUserMedia()` to upgrade preview resolution: renegotiating the front-camera track can stall its preview. The live sampler treats `requestVideoFrameCallback` as evidence of a fresh frame even if a browser's `video.currentTime` does not advance; the timer fallback still requires advancing media time. Where `ImageCapture.getPhotoCapabilities()` is available, still capture requests the advertised maximum width/height and retries default `takePhoto()` if that request fails. Capability ranges do not guarantee a supported pair; if native capture is missing or fails, canvas captures the actual preview frame. These are best-effort requests, not a guarantee of sensor maximum. Always display actual captured dimensions. After capture, sharpness uses the Laplacian-variance proxy on a center crop of up to 512 × 512 decoded image pixels; lighting uses luma/clipping proxies on a 320 px longest-side whole-frame sample. These are advisory, experimental thresholds—not a focus/autofocus, exposure, or image-quality guarantee. Stability remains preview-only and measures scene changes, not camera shake, gyroscope readings or motion blur. Spatially uneven lighting changes and moving subjects can still trigger live stability warnings; guidance says to wait for scene movement to settle, not that camera shake was measured. Near-black/white fractions are not proof of sensor clipping. Blank surfaces can appear blurry; noise can appear sharp; naturally dark/white subjects can trigger lighting warnings.

## Verification

Using the existing Node test runner, without additional dependencies (Node 22.15+ with native TypeScript support, or Node 24+):

```sh
pnpm test
pnpm check
pnpm typecheck
pnpm build
pnpm exec react-doctor --verbose --scope full
```

The metric/sampler suite covers luma conversion, aspect ratio, synthetic sharp/blurred edges, uniform/invalid frames, threshold boundaries, mixed lighting, first-frame unknown, exposure/noise-tolerant motion and recovery after movement stops, EMA, status transitions, deduplicated publishing, readiness, throttling, stream/dimension/orientation resets, hidden/resume, stale/frozen frames, extraction failure/recovery, timer fallback, cleanup, decoded captured-image assessment, and bitmap cleanup. Regression tests verify native focus thresholds survive source resets and fresh video-frame callbacks settle quality when `currentTime` is stationary. It tests the sampler lifecycle directly, not React's internal scheduler.

With `pnpm dev` running and Ego Browser installed:

```sh
pnpm test:ego

# Or run checks individually:
ego-browser nodejs < scripts/ego-browser/check-live-camera.mjs
ego-browser nodejs < scripts/ego-browser/check-annotation-ui.mjs
```

The browser checks use deterministic canvas-backed media and mocked capabilities/errors, without requesting a real device. They cover camera switching, torch, capture/retake, permission errors, responsive layouts, photo metadata, labels, annotations, and same-tab restore. The capture regression simulates stationary `video.currentTime` and verifies quality settles for both rear and front cameras; this simulates the reported Android clock behavior but does not replace physical-device testing. Successful runs close their isolated task spaces; failures leave the space open for diagnosis. Screenshots are saved under `/tmp`. Real permission prompts are not exercised by these mocks. See `scripts/ego-browser/README.md` for coverage and setup.

### Results and limits

- The current Node and E2E suites include the source-reset threshold regression and stationary-media-time checks on both simulated cameras. These are synthetic browser tests, not physical Android validation.
- Previous Node/E2E counts and the desktop 320 px-only timing profile predate the native center-crop pass and are not current evidence. No current mobile latency, battery, or end-to-end camera performance measurement is claimed.
- **Not calibrated on labeled physical-device photos.** Thresholds remain the handoff's starting values, not validated photo-quality guarantees. Android Chrome, iOS Safari, desktop physical webcams, camera switching, real torch behavior, low-light/glare, low-texture scenes, portrait/landscape changes, mobile overhead and battery usage still need device testing. Use the exact preprocessing above when calibrating, and record false positives before changing thresholds.
