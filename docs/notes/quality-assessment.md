# Quality assessment

Code: `src/lib/camera/quality.ts`, `src/lib/camera/live-quality-sampler.ts`, `src/lib/camera/captured-photo-quality.ts`, `src/components/organisms/camera-live-quality.tsx`.

Quality is checked twice. Both are estimates from pixels, not camera measurements.

## 1. Live preview (advice only)

- While the preview is live, we sample the video at most every 200 ms.
- Each sample is drawn to a small canvas (longest side 320 px) and turned to grayscale.
- Checks, each Good / Warning / Poor:
  - **Focus**: variance of a Laplacian (edge sharpness). Above 150 Good, 60–150 Warning, below 60 Poor.
  - **Lighting**: average brightness plus the share of very dark (≤15) and very bright (≥240) pixels. Poor if average is below 40 or above 220, or either share is above 25%. Warning if average is below 60 or above 195, or either share is 10% or more. It also reports the direction: too dark, too bright, mixed, or balanced.
  - **Stability**: average pixel change between two samples taken 100–400 ms apart. Below 3 Good, 3–8 Warning, above 8 Poor.
- Values are smoothed (weight 0.35), and a new rating must repeat for 3 samples before it shows.
- The overall rating is the worst of the three. When it is Warning or Poor the UI shows one hint (e.g. "Hold the camera steady…", "Increase light or turn on the torch.").
- The shutter is never disabled. The hint text says "You can capture at any time."
- If the video isn't playing, frames stall, or the canvas fails, the readings reset or show "Quality unavailable".

## 2. After capture (the saved JPEG)

- We decode the saved photo again and run the same sharpness and lighting checks on a 320 px copy. We do not reuse the live readings.
- Resolution: under 1 MP Poor, under 2 MP Warning, otherwise Good.
- File size: under 100 KB Warning, otherwise Good.
- Overall is the worst of resolution, file size, sharpness and lighting. The panel shows one advice line, such as "Low resolution — …" or "Photo looks soft — retake if fine detail matters."
- If sharpness or lighting can't be checked, they show "Not checked" and the overall rating is also unknown unless something is already Warning or Poor.
- The results are saved with the photo draft.

## Limits

- The thresholds are marked experimental in the code and need calibrating on real devices.
- A plain surface can score as blurry; image noise can score as sharp.
