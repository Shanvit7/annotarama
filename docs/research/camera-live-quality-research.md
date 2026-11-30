# Camera and live-quality research

Research conducted 2026-11-25; implementation findings added 2026-11-29.

## Question

Can the browser app give useful live guidance about camera resolution, blur, and exposure without AI or a paid capture SDK? Quality hints must stay advisory: a low rating must not block capture. The app needs no upload flow.

## What the browser and libraries provide

- `getUserMedia()` provides the camera stream and browser permission handling. Track settings report the active stream dimensions; camera capabilities and torch support vary by browser and device. [MDN: `getUserMedia`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [track settings](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings), [track capabilities](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities)
- `react-webcam` provides preview and screenshot helpers, but its `screenshotQuality` controls JPEG encoding—not blur or exposure. `react-record-webcam` offers resolution presets and recording, but no image-quality checks. Neither solves this app's main requirement.
- `react-camera-pro` offers camera switching and error messages, but its React 18 peer dependency and `styled-components` requirement make it a poor fit for this React 19 app.
- SmartCapture and Genius Scan offer related cues for identity documents or document scanning. They are commercial and domain-specific; Genius Scan's web SDK does not list blur detection.
- OpenCV.js provides image-processing tools, not a ready-made photo-quality assessor. MediaPipe provides detection and classification tasks, not general blur or exposure checks. Both would add setup without removing the need to choose and validate metrics.
- No suitable, open-source React/web package was found that provides general-purpose live blur and exposure guidance out of the box.

## Decision

Keep the native camera APIs and analyze sampled frames locally. Use Canvas-based image metrics; add no camera or computer-vision package. Show guidance without blocking capture, and report actual stream and saved-photo dimensions rather than requested values.

The initial UX review focused on live guidance. The implemented flow also checks the saved still: it recalculates sharpness and lighting and reports actual resolution and file size. A still has no motion history, so the saved result reuses the latest live stability reading; that value does not affect its overall rating.

## Implementation findings

- Lighting and movement use a whole-frame sample scaled to 320 px on its longest side. Sharpness uses a center crop up to 512 × 512 px; downscaling the whole frame first could hide blur.
- Live and saved-photo sharpness use provisional Laplacian-variance thresholds of 250 and 25. They favor ordinary object edges over text-like detail but are not calibrated against real devices or labeled photos.
- `requestVideoFrameCallback` identifies new frames even when `video.currentTime` does not advance. Timer fallback still checks for advancing media time. Unit and synthetic-camera tests cover this behavior; physical Android testing remains open.

## Limits and next step

These checks estimate image properties; they cannot tell whether a particular defect is visible or in focus. Lighting averages can miss local shadows and glare, and motion can reflect a moving subject rather than camera shake. Calibrate thresholds against representative devices and work scenes before treating them as reliable quality standards.

## Sources

- [MDN: `getUserMedia`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [`getSettings`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getSettings), [`getCapabilities`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities), and [`applyConstraints`](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/applyConstraints)
- [SmartCapture Web SDK](https://smartcapture-docs.idscan.cloud/docs/web/intro/), [Genius Scan Web SDK](https://geniusscansdk.com/sdk-web/), [OpenCV.js](https://docs.opencv.org/5.0.0/), and [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision)
- [react-webcam](https://github.com/mozmorris/react-webcam), [react-record-webcam](https://github.com/samuelweckstrom/react-record-webcam), and [react-camera-pro](https://github.com/purple-technology/react-camera-pro)
