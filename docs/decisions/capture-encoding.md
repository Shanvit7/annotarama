# Capture photo encoding

What happens between pressing **Capture** and seeing the photo, and why the JPEG
work now runs on a worker thread.

## Why we use still-photo capture

Our objective is to capture the highest practical image resolution supported by
the device and browser. The app therefore asks the camera for a still photo with
`ImageCapture.takePhoto()` as its primary method. A camera’s still-photo image
can have more detail than its live preview, which is what matters when we want
to keep the captured image as detailed as practical for inspection and
annotation.

The trade-off is time: the camera may need to prepare and process a still photo,
so capture can take longer than grabbing a frame already visible in the preview.
If still-photo capture is unavailable or fails, the app falls back to capturing
the live preview frame. That keeps capture working, but the frame may have less
detail. `ImageCapture.grabFrame()` is another way to get a live frame; it does
not provide the still-photo resolution advantage we chose `takePhoto()` for.

In short: we chose the still-photo path to match the resolution objective, and
accept some extra capture time. The faster preview-frame path is our fallback,
not our primary method.

## The short version

Before, the app squeezed the photo into a JPEG on the same thread that draws the
screen. While it squeezed, the screen froze. How long that freeze lasts depends
entirely on the device: about two seconds on a desktop with a GPU-backed
`<video>`, about 190 ms on a real Android phone.

Now the squeeze happens on a second thread. The screen keeps running, the photo
comes back just as quickly, and the file is identical.

Squeezing costs the same either way. The work did not get cheaper — it moved.
What you get is smoothness, not free computation.

## The numbers

Real device: Android 15 phone (Xiaomi 23021RAA2Y), Chrome, 12.5 MP camera
(3072 × 4080). Timer from the capture click until the review screen appears;
long tasks read with a `PerformanceObserver` on the same page.

| | deployed build (main-thread `toBlob`) | worker build |
| --- | --- | --- |
| capture → review ready | 2 235 ms, 2 270 ms | ~2 200 ms |
| main-thread long task | 181 ms, 194 ms | 73 ms (`drawImage` + bitmap only) |
| where the encode runs | main thread, blocking | worker, `convertToBlob` |
| output | 3.3 MB JPEG, 3072 × 4080 | identical |

So on a phone the worker buys **no latency**, it buys the 190 ms freeze. Both
builds reach the review screen in about 2.2 s; only one keeps the UI running
while it gets there.

Desktop production build, five warm runs, same click-to-review timer:

| case | before | after | speed win |
| --- | --- | --- | --- |
| 12 MP photo | 1 470 ms | 345 ms | 4.3× faster (−77%) |
| 2 MP photo | 1 407 ms | 105 ms | 13.4× faster (−93%) |
| real desktop camera | 6.4 s | 4.9 s | 1.3× faster (−23%) |
| freeze during save, 12 MP | 193 ms | 0 ms | gone (−100%) |

The desktop latency win is real but is a desktop story: it comes from escaping a
GPU readback stall that phones do not pay in the same way. Do not quote the
desktop multiples as phone expectations.

## What changed in the code

- `src/lib/worker/host.ts` — the only module that touches the `Worker` API:
  creates the worker on first use, assigns request ids, routes replies, rejects
  pending work if the worker dies.
- `src/lib/worker/photo-encode.ts` — `encodePhoto(canvas, quality)` returns the
  JPEG blob. Copies the canvas to an `ImageBitmap`, hands it to the worker,
  falls back to main-thread `toBlob` if `OffscreenCanvas` is missing or the
  worker errors. The `?worker` import is lazy so Node-based tests never resolve
  it.
- `src/lib/worker/photo-encode.worker.ts` — draws the bitmap into an
  `OffscreenCanvas` and calls `convertToBlob`.
- `src/lib/worker/index.ts` — re-exports `encodePhoto`, so callers import
  `@/lib/worker` and never see the thread handling.
- `src/lib/camera/capture-photo.ts` — `encodeFrameToJpeg` calls `encodePhoto` instead of `canvas.toBlob`.

Protocol between page and worker: post `{ ...payload, id }`, receive
`{ id, result }` or `{ id, error }`.

The output is byte-for-byte the same kind of JPEG at quality 0.92: 391 kB for a
desktop 12 MP frame, 3.3 MB for the phone's full-resolution 12.5 MP frame.

## Why the old path was slow

`toBlob` is asynchronous but not free: the browser reads the canvas pixels back
on the main thread, and when the canvas holds a frame copied from a live
`<video>` that readback stalls the page. Isolated single-encode timings, same
page, 1600 × 1200 source:

| probe | headless, no GPU | with GPU |
| --- | --- | --- |
| plain canvas `toBlob` | 12 ms | 2 048 ms |
| camera frame `toBlob` | 10 ms | 345 ms |
| camera frame, worker | 13 ms | 25 ms |

Read that as: the stall is a GPU readback problem, and the worker path does not
have it.

## Trade-offs worth knowing

- Moving pixels as a plain array instead of a bitmap would be far worse: an
  85 ms readback on the main thread and a 48.8 MB copy per 12 MP frame.
- A truly zero-copy path would need `MediaStreamTrackProcessor`, which only
  Chromium supports today. Not worth a browser-specific branch.
- The worker starts on the first capture of a session, which costs a few
  milliseconds once.
- The worker chunk is ~0.5 kB gzipped and only loads when a capture happens.

Verdict on a real phone: worth keeping for the removed freeze, not a speed
feature. Revisit if a device shows the hand-off costing more than the 190 ms it
saves.
