# Quality assessment

Implementation: `src/lib/camera/quality.ts`, `src/lib/camera/live-quality-sampler.ts`, `src/lib/camera/captured-photo-quality.ts`, `src/components/organisms/camera-live-quality.tsx`.

## Purpose and design

The assessment is advisory, not a camera measurement or a guarantee that an image is usable. Capture stays enabled at every rating; users decide whether to retake. Live preview and saved-photo checks answer different questions, so their results are not interchangeable:

- **Live preview** estimates sharpness (labeled “Focus” in the UI), lighting, and scene movement while the user frames the shot.
- **Saved photo** checks resolution and file size, then remeasures sharpness (labeled “Sharpness”) and lighting on the captured still. It is the same sharpness metric applied to a different image sample, not a separate focus check. Still-photo stability comes from the last live reading because a still image has no motion history.

Image pixels are converted to grayscale for analysis. Live lighting and motion use a whole-frame sample resized to 320 px on its longest side; live sharpness uses a centered crop of up to 512 × 512 pixels from the active video stream. Saved-photo sharpness uses the corresponding crop from decoded image pixels. Downscaling can hide softness, so sharpness is not measured from the 320 px whole-frame sample. These are inexpensive heuristics, not semantic image understanding.

## Why these metrics fit the annotation workflow

The checks are first-pass guidance for deciding whether to capture or retake before drawing boxes. They do not determine whether a particular defect is visible, and they do not replace inspecting the photo at the place the user plans to annotate.

- **Sharpness (shown as “Focus” in the live UI): one metric, not two.** Variance of a Laplacian is a low-cost proxy for edge detail: sharper edges generally make small features easier to distinguish and box. The app has no direct, cross-browser measurement of autofocus success or whether the intended subject is in focus. “Focus” and “Sharpness” are UI labels for the same `focus` status, not separate checks, so the score is counted once. A centered crop bounds the work and avoids downscaling away detail, but can miss softness outside the center or at the actual annotation target.
- **Lighting:** mean brightness catches broad under- or overexposure; dark/bright pixel fractions catch clipped shadows or highlights that an average can hide. Whole-frame sampling is a cheap exposure overview, but can miss a poorly lit local area where the user intends to annotate.
- **Stability:** consecutive preview frames detect scene change while the user can still wait before capture, which may help avoid a moving, blurred shot. It is not a photo-detail metric: it measures visual change, not camera shake, and a moving subject can trigger it when the camera is steady. It is shown as capture guidance; saved-photo overall quality does not include stability.
- **Resolution:** decoded pixel count is a device-independent estimate of available detail and supports the high-resolution capture objective. It cannot establish that the image is sharp or that its pixels show the relevant feature.
- **File size:** an unusually small file can flag a thumbnail or unexpectedly low-detail image. Byte count varies with scene content and browser encoding, so it is only a weak warning—not a positive quality score or proof of annotation suitability.

Thresholds are explicit, easy to inspect, and currently heuristic. The project has no representative device/image dataset to justify universal cutoffs; these values are initial decision boundaries to surface likely issues, not calibrated pass/fail standards.

## Metrics and thresholds

| Check | Measurement | Good | Warning | Poor |
| --- | --- | --- | --- | --- |
| Sharpness (live UI label: Focus) | Variance of a 4-neighbor Laplacian over grayscale pixels. Higher usually means more edges; it does not measure autofocus or prove detail is in focus. | Above threshold | At or above warning threshold, up to good threshold | Below warning threshold |
| Lighting | Mean grayscale brightness (0–255), plus fraction of pixels at or below 15 (dark) and at or above 240 (bright). | Mean 60–195 and both fractions below 10% | Mean below 60 or above 195, or either fraction at least 10% | Mean below 40 or above 220, or either fraction above 25% |
| Stability | Mean absolute difference of 4 × 4 block averages in consecutive 320 px preview samples, after subtracting frame-wide brightness change and normalizing to a 200 ms interval. Measures scene change, not camera shake specifically. | Below 3 | 3–8 inclusive | Above 8 |
| Resolution | `width × height / 1,000,000` megapixels from decoded photo dimensions. | At least 2 MP | 1 to under 2 MP | Under 1 MP |
| File size | Original photo byte count. | At least 100,000 bytes | Under 100,000 bytes | No poor rating |

Focus uses the same provisional thresholds for live and saved-photo checks: Laplacian variance above 250 is Good, 25–250 is Warning, and below 25 is Poor. These lower thresholds avoid treating ordinary clean object contours as blurry just because they lack text-like edge density; they remain uncalibrated. Live sharpness is measured on up to 512 × 512 pixels from the video stream; saved-photo sharpness uses up to 512 × 512 decoded image pixels. Equal thresholds do not make scores directly comparable because stream and still-photo resolution and processing can differ. Thresholds remain uncalibrated heuristics.

Lighting severity checks the Poor conditions first. The dark/bright direction is based on the Warning cutoffs: both directions means **Mixed**. File size is only a small-file warning; a larger file is not evidence of better image quality.

## Live preview behavior

- The sampler observes the existing video stream at most every 200 ms; it does not own or stop the camera. Supported browsers transfer one frame at a time to the existing photo-quality worker, keeping pixel readback and analysis off the UI thread. Sampling backs off to as little as once per second on slow devices; frames never queue.
- `requestVideoFrameCallback` signals a fresh frame even when `video.currentTime` does not advance. Timer fallback still rejects duplicate media times; if it cannot verify a new frame, the reading becomes unavailable rather than staying indefinitely stale.
- Lighting and motion use the whole frame resized to a longest side of 320 px. Motion averages 4 × 4 pixel blocks, subtracts global brightness drift, and normalizes differences to 200 ms so slower sampling on mobile does not exaggerate movement. Sensor noise, small handheld jitter, and auto-exposure changes should not masquerade as large movement. Spatially uneven flicker and moving subjects can still trigger warnings. Focus uses the centered crop at video-stream pixel resolution.
- Motion is compared only when frames are at most 1,500 ms apart; longer gaps clear motion history without restarting focus/lighting warmup. A slow mobile frame no longer repeatedly resets every check into loading. A preview that produces no fresh samples for two seconds becomes unavailable. Stream changes, hidden-page transitions, and readback failures reset readings or mark them unavailable.
- Worker failure or a two-second stalled frame job falls back to throttled main-thread sampling. Late results are discarded after camera changes or cleanup. Analysis pauses while torch constraints apply, leaving controls responsive and restarting measurements after the light changes.
- Measurements are smoothed with an exponential moving average (new-sample weight 0.35). The first valid reading appears immediately at every severity, so alternating Warning/Poor samples cannot leave the scan loading forever. Subsequent changes need three consecutive matching samples to avoid flicker. Unknown readings clear immediately.
- Overall live status is the worst of focus, lighting, and stability. The UI gives one prioritized suggestion; none of these states disables the shutter.

## Saved-photo behavior

- The captured image is decoded with orientation applied. Sharpness is checked on the native center crop; lighting is checked on the entire image resized to a longest side of 320 px.
- Resolution, file size, sharpness, and lighting combine by worst severity. A known Warning or Poor takes precedence over an unavailable check; otherwise an unavailable sharpness or lighting result makes overall **Unknown**.
- Advice prioritizes low resolution, then Poor sharpness or lighting, then warnings. If analysis cannot run, the user is told to inspect the photo.

## Limits and calibration

Thresholds are experimental heuristics, not universal standards. They need calibration against representative devices, camera pipelines, lighting, and real manufacturing scenes. Plain surfaces can look blurry to a Laplacian metric; texture or noise can look sharp. Brightness averages can hide local glare or shadows. Stability can flag a changing subject even when the camera is steady. File size varies with scene detail and browser JPEG encoding, so it is only a weak thumbnail warning.

Related: [Technology choices](technology-choices.md).
