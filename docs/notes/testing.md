# Testing notes

This documents behavior covered by the current test suites, not line or branch coverage. `pnpm test` runs Node unit tests; `pnpm test:e2e` runs Playwright tests. The optional Ego Browser suite runs with `pnpm test:ego` and has separate setup below.

| Test area | What current tests exercise | Test files |
| --- | --- | --- |
| Camera decisions | Camera error-to-recovery messages and choosing the advertised still-photo dimensions. | `scripts/tests/use-camera.test.mjs` |
| Quality calculations | Grayscale conversion, brightness/clipping and sharpness metrics, motion difference, resolution/file-size cutoffs, severity ordering, advice priority, smoothing, and threshold boundaries. | `scripts/tests/camera-quality.test.mjs` |
| Saved-photo analysis | Pixel-based assessment, sharp/soft/dark fixtures, bitmap reuse/cleanup, and unreadable-image fallback. | `scripts/tests/captured-photo-quality.test.mjs` |
| Annotation editing logic | Keyboard move/resize increments and image-bound clamping; per-draft save ordering and continuing after a failed save. | `scripts/tests/annotation-keyboard.test.mjs`, `scripts/tests/annotation-save-queue.test.mjs` |
| Capture and recovery in browser | Synthetic-camera startup and switching, quality response to soft or stalled preview, permission denial and retry, unsupported/rejected still-photo paths, torch state, and preservation of the native JPEG. | `e2e/capture.spec.ts` |
| Annotation workflow in browser | Draw and label a box, save and restore after refresh, delete confirmation, labeled and unlabeled leave-page behavior, keyboard edits, touch draw/move, and alignment through viewport resize, button zoom, and pinch zoom. | `e2e/capture.spec.ts`, `e2e/annotation-coverage.spec.ts` |
| Persistence failure in browser | Delete the active draft from IndexedDB, then verify a later annotation save shows the error state. | `e2e/annotation-coverage.spec.ts` |
| Draft cleanup and routing | Next-visit cleanup of closed-tab and expired drafts; unmatched route shows 404. | `e2e/photo-draft-cleanup.spec.ts`, `e2e/not-found.spec.ts` |
| Manual browser QA | Home layout; live/saved camera behavior at multiple sizes; annotation touch, zoom, restore, cleanup, and IndexedDB failure paths. | `scripts/ego-browser/` |

## Optional Ego Browser setup

`pnpm test:ego` requires Ego Browser and a local app server. Start the app in one terminal, then run the checks in another:

```sh
pnpm dev
pnpm test:ego
```

The suite defaults to `http://localhost:3000`, runs its checks sequentially, and uses isolated Ego Browser task spaces. Ego Browser is **not** required for `pnpm test` or `pnpm test:e2e`. See [`scripts/ego-browser/README.md`](../../scripts/ego-browser/README.md) for coverage and individual-check instructions.

## What these tests do not establish

- Playwright runs with Desktop Chrome and a synthetic camera. Safari/iOS-specific paths are selected by user-agent/capability fixtures; this is not a run on physical Safari or iOS hardware.
- Synthetic images and camera behavior verify code paths, not real-device image quality. Quality thresholds still need calibration on representative devices and scenes.
- Alignment is checked through one viewport resize and zoom paths, not every image size or aspect ratio. The induced save failure tests a missing draft record, not storage quota exhaustion or every IndexedDB failure mode.
- The suites do not establish browser/device compatibility, performance on low-end hardware, or hardware-camera reliability.
- Biome and TypeScript checks (`pnpm check`, `pnpm typecheck`) catch static issues but are not behavioral tests.
