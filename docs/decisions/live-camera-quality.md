# Live camera quality

Live camera checks are advisory: they never disable the shutter, capture automatically, enable the torch, or upload frames. After capture, review separately analyzes the decoded saved JPEG for sharpness and lighting, alongside its actual resolution and file size. The photo assessment does not reuse preview readings; the two images can differ in resolution, exposure, focus, and processing. Camera controls sit inside the preview; very short screens scroll the preview/quality region instead of collapsing the viewfinder. The live preview shows a four-corner center framing guide; it is a visual composition aid and does not control autofocus.

## Pipeline and experimental defaults

`useCamera` owns the stream. `useLiveImageQuality` is enabled only while preview status is `live`; its hook cancels sampling when capture completes or the camera stops. After capture, `assessCapturedPhoto` decodes the saved blob, downsamples it to the same 320px longest-side analysis size, and computes sharpness and lighting from those pixels. The assessment is saved with the photo draft and shown in review and annotation details; older drafts without the result show `Not checked`. Analysis failures leave capture usable and report unknown checks. The compact summary also displays decoded photo dimensions and encoded file size. On desktop and short-landscape layouts, the photo sits left of a right-side inspector, with photo details above annotations. On narrow portrait screens, the inspector follows the photo, with annotations before photo details. Sampling observes the existing video, not another camera stream.

- Native video frame callbacks, with a 200 ms minimum sample interval; timer fallback when unsupported. A watchdog removes stale results after a gap greater than 400 ms. Frozen fallback frames cannot recover until video media time advances.
- One reusable canvas, `willReadFrequently: true`; preserve intrinsic aspect ratio, cap longest analysis side at 320, never upscale. Canvas and two independent grayscale buffers resize only when needed.
- Luma: rounded `0.299R + 0.587G + 0.114B`. Dark pixels: luma ≤15; bright pixels: ≥240.
- Focus: population variance of the four-neighbor Laplacian over interior pixels, without clamping responses. Good >150, warning 60–150, poor <60. Too few samples: unknown.
- Lighting: mean luma good 60–195; warning 40–<60 or >195–220; poor <40 or >220. Dark/bright fractions good <0.10, warning 0.10–0.25, poor >0.25. Worst check wins. Both directions failing produces mixed-lighting advice.
- Stability: grayscale mean absolute difference. Good <3, warning 3–8, poor >8; first frame and sample gaps outside 100–400 ms are unknown.
- Smooth raw measurements with EMA alpha 0.35. Require three consecutive candidate statuses before showing each check; lighting direction settles with lighting severity. Missing measurements become unknown immediately. Overall severity: poor, then warning, then unknown, then good.
- Camera/track changes, intrinsic dimension changes, orientation changes, interruptions and visibility changes reset history. Hidden documents suspend both timers and callbacks. Pixel extraction failures show unavailable without affecting capture.
- Publish only changed statuses or resolution metadata. Only the stable main message is an ARIA live region, not each sample. Guidance priority: poor before warning, then stability, lighting, focus. Torch is suggested only when supported and off.

Resolution explicitly means **preview resolution**, not still-photo resolution. Captured-photo details use the actual decoded image dimensions and encoded blob size. Preview startup requests ideal 3840×2160 dimensions with `resizeMode: none` preferred, then uses the dimensions the browser actually provides. Do not call `applyConstraints()` after `getUserMedia()` to upgrade preview resolution: renegotiating the front-camera track can stall its preview and keep live quality checks in their loading state. Where `ImageCapture.getPhotoCapabilities()` is available, still capture requests the advertised maximum width/height and retries default `takePhoto()` if that request fails. Capability ranges do not guarantee a supported pair; if native capture is missing or fails, canvas captures the actual preview frame. These are best-effort requests, not a guarantee of sensor maximum. Always display actual captured dimensions. After capture, sharpness uses the Laplacian-variance proxy and lighting uses luma/clipping proxies on the decoded saved image, with the same 320px longest-side downsampling as preview. These are advisory, experimental thresholds—not a focus/autofocus, exposure, or image-quality guarantee. Stability remains preview-only and measures scene changes, not camera shake, gyroscope readings or motion blur. Exposure changes and moving subjects can trigger live stability warnings. Near-black/white fractions are not proof of sensor clipping. Blank surfaces can appear blurry; noise can appear sharp; naturally dark/white subjects can trigger lighting warnings.

## Verification

Using the existing Node test runner, without additional dependencies (Node 22.15+ with native TypeScript support, or Node 24+):

```sh
pnpm test
pnpm check
pnpm typecheck
pnpm build
pnpm exec react-doctor --verbose --scope full
```

The metric/sampler suite covers luma conversion, aspect ratio, synthetic sharp/blurred edges, uniform/invalid frames, threshold boundaries, mixed lighting, first-frame unknown, MAD, EMA, status transitions, deduplicated publishing, readiness, throttling, stream/dimension/orientation resets, hidden/resume, stale/frozen frames, extraction failure/recovery, timer fallback, cleanup, decoded captured-image assessment, and bitmap cleanup. It tests the sampler lifecycle directly, not React's internal scheduler.

With `pnpm dev` running and Ego Browser installed:

```sh
pnpm test:ego

# Or run checks individually:
ego-browser nodejs < scripts/ego-browser/check-live-camera.mjs
ego-browser nodejs < scripts/ego-browser/check-annotation-ui.mjs
```

The browser checks use deterministic canvas-backed media and mocked capabilities/errors, without requesting a real device. They cover camera switching, torch, capture/retake, permission errors, responsive layouts, photo metadata, labels, annotations, and same-tab restore. Successful runs close their isolated task spaces; failures leave the space open for diagnosis. Screenshots are saved under `/tmp`. Real permission prompts are not exercised by these mocks. See `scripts/ego-browser/README.md` for coverage and setup.

### Results and limits

- 31 Node tests passed; capture → annotate → refresh E2E passed (2/2); typecheck, production build, Knip and changed-file React Doctor (100/100) passed. Biome checks passed for changed files.
- Browser smoke checks passed at all five sizes. Minimum viewfinder height remains 10rem; short layouts allow vertical scrolling. The automation host delivered the dark canvas fixture at irregular, sometimes roughly one-second intervals; unavailable/warmup is therefore expected. Stable dark/torch guidance is verified in unit tests, not claimed as a full end-to-end camera calibration.
- Desktop Chromium synthetic profile: 320×240 analysis of a 640×480 striped canvas, 20 warmup iterations plus 100 measured iterations, including downsampling/readback, grayscale, metrics, MAD and filtering. Median 1.1 ms, p95 13.6 ms on this machine. Balanced fixture mean luma 153, zero dark/bright fractions, Laplacian variance 1832.15. This is a local synthetic measurement, not mobile performance, battery consumption, native camera latency, or a preview-FPS guarantee. It does not justify moving quality analysis to a worker; photo encoding uses a separate worker path.
- Changed-file React Doctor: 100/100, no issues found.
- **Not calibrated on labeled physical-device photos.** Thresholds remain the handoff's starting values, not validated photo-quality guarantees. Android Chrome, iOS Safari, desktop physical webcams, camera switching, real torch behavior, low-light/glare, low-texture scenes, portrait/landscape changes, mobile overhead and battery usage still need device testing. Use the exact preprocessing above when calibrating, and record false positives before changing thresholds.
