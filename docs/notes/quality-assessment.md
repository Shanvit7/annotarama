# Quality assessment

Implementation: `src/lib/camera/quality.ts`, `src/lib/camera/live-quality-sampler.ts`, `src/lib/camera/captured-photo-quality.ts`, `src/components/organisms/camera-live-quality.tsx`.

## Purpose and design

Quality checks are guidance, not a guarantee that a photo is usable. Capture remains available at every rating; users decide whether to retake. Preview and saved-photo checks measure different things:

- **Live preview** estimates sharpness (labeled “Focus” in the UI), lighting, and scene movement while the user frames the shot.
- **Saved photo** checks resolution and file size, then remeasures sharpness (labeled “Sharpness”) and lighting on the captured still. It is the same sharpness metric applied to a different image sample, not a separate focus check. The result carries over the latest live stability reading, but stability does not affect the saved-photo overall rating.

Analysis uses grayscale pixels. Lighting and motion use a whole-frame sample scaled to 320 px on its longest side. Sharpness uses a centered crop up to 512 × 512 px, so downscaling does not hide fine detail. Saved-photo sharpness uses the same crop on the decoded image.

## Why these metrics fit the annotation workflow

The checks help users decide whether to capture or retake before drawing. They cannot tell whether a specific defect is visible; inspect the area you plan to annotate.

- **Sharpness:** Variance of a Laplacian estimates edge detail; it does not detect autofocus or confirm the intended subject is in focus. The live UI calls it “Focus” and the saved-photo UI calls it “Sharpness,” but both use the same metric. A centered crop can miss blur elsewhere in the image.
- **Lighting:** Mean brightness catches broad under- or overexposure. Dark and bright pixel counts catch clipped areas an average can hide, but checks may miss local shadows or glare.
- **Stability:** Consecutive preview frames show scene changes before capture. This is not a camera-shake measurement; a moving subject can trigger it while the camera is steady. Saved-photo quality does not include stability.
- **Resolution:** Pixel count estimates available detail. It does not show whether the image is sharp or captures the feature of interest.
- **File size:** A very small file may be a thumbnail. Size also depends on scene detail and browser encoding, so a large file is not evidence of quality.

Thresholds are starting points, not calibrated pass/fail standards. There is no representative device and image dataset to establish universal cutoffs.

## Metrics and thresholds

| Check | Measurement | Good | Warning | Poor |
| --- | --- | --- | --- | --- |
| Sharpness (live UI label: Focus) | Variance of a 4-neighbor Laplacian over grayscale pixels. Higher usually means more edges; it does not measure autofocus or prove detail is in focus. | Above threshold | At or above warning threshold, up to good threshold | Below warning threshold |
| Lighting | Mean grayscale brightness (0–255), plus fraction of pixels at or below 15 (dark) and at or above 240 (bright). | Mean 60–195 and both fractions below 10% | Mean below 60 or above 195, or either fraction at least 10% | Mean below 40 or above 220, or either fraction above 25% |
| Stability | Mean absolute difference of 4 × 4 block averages in consecutive 320 px preview samples, after subtracting frame-wide brightness change and normalizing to a 200 ms interval. Measures scene change, not camera shake specifically. | Below 3 | 3–8 inclusive | Above 8 |
| Resolution | `width × height / 1,000,000` megapixels from decoded photo dimensions. | At least 2 MP | 1 to under 2 MP | Under 1 MP |
| File size | Original photo byte count. | At least 100,000 bytes | Under 100,000 bytes | No poor rating |

Sharpness uses the same provisional thresholds on preview and saved photos: Good above 250, Warning from 25 to 250, Poor below 25. They favor ordinary object edges over text-like detail, but still need calibration. Preview and still images can score differently because their resolution and processing differ.

Lighting checks Poor limits before Warning limits. If both dark and bright pixels cross their warning thresholds, direction is **Mixed**. File size only warns when it is small.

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

The thresholds still need testing on real devices and manufacturing scenes. Plain surfaces may look blurry; texture or noise may look sharp. Brightness averages can miss glare or shadows, and a moving subject can trigger a stability warning. File size is only a weak thumbnail check.

Related: [Technology choices](technology-choices.md).
