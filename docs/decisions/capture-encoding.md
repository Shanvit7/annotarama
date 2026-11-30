# JPEG encoding for preview captures

Native still photos are saved as the camera returns them. This decision applies only when Annotarama has to capture a frame from the live preview.

## Current behavior

When `ImageCapture.takePhoto()` is unavailable or fails, `src/lib/camera/capture-photo.ts` draws the current video frame to a canvas and encodes it as JPEG at quality `0.92`. `src/lib/worker/photo-encode.ts` uses `OffscreenCanvas` in a web worker when supported, and falls back to `canvas.toBlob()` on the main thread if worker encoding is unavailable or fails.

The worker keeps the page responsive during encoding; it does not reduce the work or make the camera frame higher resolution. The fallback image cannot contain more detail than the live preview.

## Why move encoding off the main thread

Canvas readback and JPEG encoding can block the interface, especially when a GPU-backed video frame is copied to canvas. A worker moved that work off the UI thread in testing. The actual benefit depends on the device; on one Android phone it removed a 190 ms long task but did not shorten the time to show the photo.

### Earlier measurements

These measurements compare an earlier main-thread encoder with the worker encoder. They are useful as a record of that experiment, not as a guarantee for current browsers or devices.

Android 15, Xiaomi 23021RAA2Y, Chrome, 3072 × 4080 photo:

| Measure | Main-thread encoder | Worker encoder |
| --- | ---: | ---: |
| Capture to review | 2,235–2,270 ms | About 2,200 ms |
| Longest relevant task | 181–194 ms | 73 ms (`drawImage` and bitmap creation) |
| Output | 3.3 MB JPEG | Same output |

Desktop production build, five warm runs:

| Input | Main-thread encoder | Worker encoder |
| --- | ---: | ---: |
| 12 MP photo | 1,470 ms | 345 ms |
| 2 MP photo | 1,407 ms | 105 ms |
| Desktop camera | 6.4 s | 4.9 s |
| 12 MP UI freeze | 193 ms | Not observed |

The desktop speedup came from avoiding a GPU readback stall and should not be used to predict phone performance. Test on the target device before drawing conclusions.

## Implementation

- `src/lib/worker/host.ts` creates the worker on demand and routes replies by request ID. If it fails, pending requests reject.
- `src/lib/worker/photo-encode.ts` copies the canvas into an `ImageBitmap`, then sends it to the worker. Main-thread `toBlob()` is the fallback.
- `src/lib/worker/photo-encode.worker.ts` draws the bitmap into `OffscreenCanvas` and calls `convertToBlob()`.
- `src/lib/camera/capture-photo.ts` calls `encodePhoto()` only for the canvas fallback. Native still-photo JPEGs are not decoded and re-encoded for saving.

The worker uses transferable bitmaps rather than copying raw pixels. An earlier probe found that a 12 MP raw-pixel copy took 48.8 MB and added an 85 ms main-thread readback. `MediaStreamTrackProcessor` could avoid some copies, but browser support is not broad enough to rely on it.

## Limits

- Worker support is feature-detected. Main-thread encoding remains necessary as a compatibility fallback.
- Worker startup adds a few milliseconds on first use; the worker chunk loads only when capture needs it.
- Revisit this choice if measurements on a supported target device show worker hand-off costs outweigh the UI responsiveness benefit.
