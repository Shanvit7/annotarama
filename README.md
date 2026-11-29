<p align="center">
  <img src="public/favicon.svg" alt="Annotarama logo" width="72" height="72" />
</p>

# Annotarama

Capture photos in the browser, check image quality, and mark areas with editable, labeled boxes. Photos and annotations are saved locally for the current tab and restored after refresh. No account required. Product scope: [`docs/OBJECTIVES.md`](docs/OBJECTIVES.md).

## Setup

Requires Node.js 22+ and pnpm 12.

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

Open `/capture` on `localhost` to start. Camera access requires a secure context: `localhost` or HTTPS.

Checks:

```bash
pnpm exec playwright install chromium # once per machine
pnpm test         # unit tests
pnpm test:e2e     # browser tests for capture, annotation, and restore
pnpm check        # Biome
pnpm typecheck
pnpm knip
pnpm build
```

Deploy: enable **Settings → Pages → GitHub Actions**. Each push to `main` builds and deploys the pre-rendered app to <https://shanvit7.github.io/annotarama/>.

## Implementation decisions

### Tech stack

- React 19, TanStack Start / Router
- Vite 8
- Tailwind CSS 4, visual system in [`DESIGN.md`](DESIGN.md)
- TypeScript, Biome, Playwright
- `@annotorious/react` (rectangle editing), Dexie/IndexedDB (storage)

### Quality gates and testing

- Husky runs Biome on staged files before commit. Pull requests to `main` run unit tests, Chromium Playwright end-to-end tests, Biome checks, TypeScript, Knip, and a production build; failures fail the CI workflow.
- Node's built-in test runner covers focused logic in `scripts/tests/`; Playwright flows in `e2e/` exercise capture, annotation, and draft restore.
- CodeQL analyzes JavaScript/TypeScript on pull requests and weekly; it can also be run manually. React Doctor reports PR diagnostics and a health score, but remains advisory. GitHub Pages deploys from `main` after a successful build.

### Camera, torch, and quality

- Requests the camera’s highest reported still-photo resolution with `takePhoto()` to meet the high-resolution capture objective. If that fails, retries default still capture, then falls back to a live-preview frame. Still capture can take longer; details: [`docs/decisions/capture-encoding.md`](docs/decisions/capture-encoding.md) and [`docs/research/`](docs/research).
- Torch controls appear only when the active camera reports support.
- Preview quality checks are guidance; sharpness and lighting are checked again on the captured photo. See [`docs/decisions/live-camera-quality.md`](docs/decisions/live-camera-quality.md).
- If the camera is interrupted, the app releases the stream and asks the user to restart it.

### Annotations and storage

- Draw, select, move, resize, label, and delete rectangular annotations with Annotorious. Photos and annotations are saved in IndexedDB for the current tab and restored after refresh. See [`docs/decisions/annotation-editor.md`](docs/decisions/annotation-editor.md).

### UI

- **Home (`/`)** gives the job one clear promise—“Mark what needs attention.”—and one direct path into capture.
- **Capture (`/capture`)** puts the live view first, with real-time quality cues and supported camera controls. Review the actual photo, resolution, and quality; retake or move straight to annotation.
- **Annotate (`/annotate`)** keeps the photo central: draw, adjust, and label numbered boxes, with the annotation list and photo details beside it or below. Edits save automatically and return after refresh.
- **Responsive by design:** the camera fills the mobile view; captured photos remain whole and uncropped while the editing layout reshapes around them.

## Known limitations

- Image-quality thresholds are initial values and may need tuning for different cameras and working conditions.
- Camera and torch capabilities vary by browser and device. On iOS Safari, still photos are limited to the live-preview resolution: WebKit's `ImageCapture` blob path fails, so the app grabs the preview frame at the negotiated (up to 3840×2160 ideal) stream size.
- iOS Safari cannot reach full sensor resolution without leaving the app. A native `<input type="file" accept="image/*" capture>` would open the system camera and return a full-resolution photo, but it replaces the in-app preview, framing guide, live quality hints, and torch control, so this app keeps the in-app workflow and treats the resolution cap as a documented trade-off.
- Post-capture focus is measured on a native-resolution 512×512 center region rather than the whole frame. Downscaling a full frame re-sharpens soft pixels and reports every photo as good; the center region preserves real sensor detail. The stored photo itself is never cropped, downscaled, or re-encoded.
- A camera’s reported maximum width and height may not work together. The app displays the dimensions of the photo it actually captured.
- Photos are stored locally for the current tab. Cleanup runs on a later visit and is best-effort; there is no export, archive, or server sync.
