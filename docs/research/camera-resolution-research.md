# Requesting maximum practical camera resolution

Research date: 2026-12-11

## Findings

“Highest supported” is best-effort, not a guarantee of the sensor’s theoretical maximum. A browser can expose track capabilities that do not correspond to a supported width/height pair, choose the closest mode, crop/scale the stream, or omit capability APIs. Always report actual stream and saved-photo dimensions rather than requested values.

### Live preview and preview-frame fallback

- Request high dimensions with `ideal`, not `exact`: mandatory `min`/`max`/`exact` constraints can reject on devices that cannot satisfy them. `ideal` asks the user agent for a preference while preserving a viable fallback.
- Prefer `resizeMode: { ideal: "none" }` where supported to ask the browser not to crop or scale the selected camera mode.
- After permission and track creation, inspect `MediaStreamTrack.getCapabilities()` when available, then request its advertised width/height maxima as `ideal` values once, before showing the preview. Re-read `getSettings()` and use `video.videoWidth`/`video.videoHeight` as actual negotiated preview dimensions. If capabilities or applying constraints fail, keep the original stream.
- A canvas fallback captures the current video frame at the actual `videoWidth × videoHeight`; it cannot use a still-photo sensor mode that the browser does not expose.

### Native still capture

- Feature-detect `ImageCapture` and `getPhotoCapabilities()` separately.
- If photo width and height ranges are available, request their advertised maxima with `takePhoto({ imageWidth, imageHeight })`. The spec exposes ranges independently, not guaranteed supported pairs; the user agent may select the closest mode, and API support varies.
- If the requested maximum settings fail, retry default `takePhoto()` before falling back to the video frame.
- Decode the returned `Blob` and report its actual pixel dimensions. Capability ranges and requested dimensions are not evidence of the produced image size.

## Implementation in Annotarama

`src/hooks/use-camera.ts` requests a high-resolution, no-resize preview; before preview playback it asks the active track for its advertised maximum dimensions as ideals. Native still capture asks for the maxima reported by `getPhotoCapabilities()` and retries default `takePhoto()` if those settings fail. Existing canvas fallback remains available. `CapturedPhoto.width` and `.height` come from the decoded image, so review reports achieved resolution.

This maximizes the best available result while keeping capture recoverable. It does not promise identical resolution across hardware/browsers. Startup may take longer when a device switches to its highest reported preview mode. Verify behavior on representative Android Chrome and iOS Safari devices.

## Primary sources

- [W3C Media Capture and Streams — constraints](https://www.w3.org/TR/mediacapture-streams/#mediastreamconstraints): ideal preferences versus required constraints.
- [W3C Media Capture and Streams — track capabilities](https://www.w3.org/TR/mediacapture-streams/#media-track-capabilities), [settings](https://www.w3.org/TR/mediacapture-streams/#media-track-settings), and [`resizeMode`](https://www.w3.org/TR/mediacapture-streams/#dom-mediatrackcapabilities-resizemode).
- [W3C Image Capture — `PhotoCapabilities`](https://www.w3.org/TR/image-capture/#dictdef-photocapabilities), [`PhotoSettings`](https://www.w3.org/TR/image-capture/#dictdef-photosettings), and [capture methods](https://www.w3.org/TR/image-capture/#methods).
- [MDN `ImageCapture`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture), [`getPhotoCapabilities()`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture/getPhotoCapabilities), and [`takePhoto()`](https://developer.mozilla.org/en-US/docs/Web/API/ImageCapture/takePhoto) for compatibility notes.
