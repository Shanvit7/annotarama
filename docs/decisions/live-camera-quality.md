# Live camera quality

## Decision

Show quality hints while the camera preview is live, but never block capture. After capture, check the saved photo separately and let users review or retake it. No frames are uploaded.

Live checks estimate sharpness (called “Focus” in the UI), lighting, and scene movement. Saved-photo checks measure its sharpness, lighting, resolution, and file size. A still image has no motion history, so its stability field carries the latest preview reading; stability is not included in the saved-photo overall rating.

## Implementation

- `useCamera` owns the camera stream. `useLiveImageQuality` samples only while the preview is live and stops when capture ends or the camera is released.
- Lighting and movement use the full frame scaled to 320 px on its longest side. Sharpness uses a centered crop up to 512 × 512 px to preserve detail.
- Sample every 200 ms when possible. Use `requestVideoFrameCallback` for fresh frames; timer fallback checks that video time advanced. If no fresh frame arrives for two seconds, show the reading as unavailable.
- Analysis runs in a worker when supported, with a throttled main-thread fallback. Frames do not queue; late results are discarded after camera changes or cleanup.
- Smooth readings to avoid flicker, but show the first valid result immediately. The UI displays the worst live status and one prioritized suggestion. It never disables the shutter.
- The preview includes a four-corner center guide. It helps frame the subject but does not control autofocus.
- On short screens, the preview and quality panel can scroll instead of shrinking the viewfinder. Wide and short-landscape layouts put the inspector beside the photo; portrait layouts place it below.

## Limits

These checks are inexpensive image heuristics, not focus or exposure sensors. They can miss a blurry subject outside the center crop, mistake a moving subject for camera shake, or miss local glare and shadows. Thresholds have not been calibrated on representative physical devices and work scenes. Full metrics and thresholds: [`docs/notes/quality-assessment.md`](../notes/quality-assessment.md).

## Verification

`pnpm test` and `pnpm test:e2e` cover metric thresholds, sampling behavior, camera state, and synthetic-camera flows. Ego Browser uses mocked media and cannot verify physical camera behavior. See [`docs/notes/testing.md`](../notes/testing.md) and [`scripts/ego-browser/README.md`](../../scripts/ego-browser/README.md).
