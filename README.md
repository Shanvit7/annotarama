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
- Architecture: pages under `src/routes/` compose atomic-design components from `src/components/`. Camera plumbing lives in `src/lib/camera/` (`camera-types`, `camera-state`, `camera-errors`, `camera-stream`, `capture-photo`, `camera-torch`); `useCamera` holds only React state and orchestration.

### Quality gates and testing

- Husky runs Biome on staged files before commit. Pull requests to `main` run unit tests, Chromium Playwright end-to-end tests, Biome checks, TypeScript, Knip, and a production build; failures fail the CI workflow.
- Node's built-in test runner covers focused logic in `scripts/tests/`; Playwright flows in `e2e/` exercise capture, annotation, and draft restore.
- CodeQL analyzes JavaScript/TypeScript on pull requests and weekly; it can also be run manually. React Doctor reports PR diagnostics and a health score, but remains advisory. GitHub Pages deploys from `main` after a successful build.

### Camera, torch, and quality

- Favors native still-photo capture to meet the highest-practical-resolution objective: requests the reported maximum width/height pair once, then lets the camera choose its default still mode if that pair is rejected. It falls back to a live-preview frame if native still capture is unsupported or fails. Native still capture can use a different aspect ratio or field of view than the preview; matching the preview exactly would limit capture to the negotiated video-stream resolution. Details: [`docs/notes/image-capture.md`](docs/notes/image-capture.md), [`docs/decisions/capture-encoding.md`](docs/decisions/capture-encoding.md), and [`docs/research/`](docs/research).
- Torch controls appear only when the active camera reports support. A pending indicator acknowledges taps immediately; on/off reflects the state reported by the camera. If the browser omits that setting, the control stays explicitly unknown instead of claiming success. Live analysis pauses during the hardware change.
- Live quality is advisory: sharpness uses a center crop up to 512 × 512 video-stream pixels; lighting and motion use the whole frame resized to a 320 px longest side. Supported browsers analyze one frame at a time in a worker, with adaptive sampling and a bounded fallback when analysis stalls. Slow mobile frames do not restart quality warmup. Video-frame callbacks count as fresh frames even if the media clock is stationary; the timer fallback rejects duplicate media times. The same heuristic sharpness thresholds are used for saved photos, but differing stream/still resolutions can produce different scores. See [`docs/notes/quality-assessment.md`](docs/notes/quality-assessment.md) and [`docs/decisions/live-camera-quality.md`](docs/decisions/live-camera-quality.md).
- If the camera is interrupted, the app releases the stream, discards any in-flight capture result, and asks the user to restart it.

### Annotations and storage

- Draw, select, move, resize, label, and delete rectangular annotations with Annotorious. Photos and annotations are saved in IndexedDB for the current tab and restored after refresh. See [`docs/decisions/annotation-editor.md`](docs/decisions/annotation-editor.md).

### UI

- **Home (`/`)** gives the job one clear promise—“Mark what needs attention.”—and one direct path into capture.
- **Capture (`/capture`)** puts the live view first, with real-time quality cues and supported camera controls. Review the actual photo, resolution, and quality; retake or move straight to annotation.
- **Annotate (`/annotate`)** keeps the photo central: draw, adjust, and label numbered boxes, with the annotation list and photo details beside it or below. Edits save automatically and return after refresh.
- **Responsive by design:** the camera fills the mobile view; captured photos remain whole and uncropped while the editing layout reshapes around them.

## Demo

- Hosted: <https://shanvit7.github.io/annotarama/> (open `/capture`; camera needs HTTPS or `localhost`, both satisfied).
- Local: `pnpm dev`, then `/capture`.

## Technical notes

Deliverable summaries; each links to the full note with the reasoning and rejected alternatives.

- **Capture strategy** — [`docs/notes/image-capture.md`](docs/notes/image-capture.md), [`docs/decisions/capture-encoding.md`](docs/decisions/capture-encoding.md): native `ImageCapture.takePhoto()` at the advertised maximum width/height pair, one attempt then the camera default, canvas fallback, and the documented iOS Safari path.
- **Quality assessment** — [`docs/notes/quality-assessment.md`](docs/notes/quality-assessment.md), [`docs/decisions/live-camera-quality.md`](docs/decisions/live-camera-quality.md): live worker-backed sampling, sharpness/lighting/motion metrics, threshold values, and the evidence rule that requires sustained motion instead of one noisy frame.
- **Annotation approach** — [`docs/notes/annotation.md`](docs/notes/annotation.md), [`docs/decisions/annotation-editor.md`](docs/decisions/annotation-editor.md): Annotorious rectangles, normalized coordinates for resize alignment, draft persistence and save ordering.
- **Testing** — [`docs/notes/testing.md`](docs/notes/testing.md): what each suite covers, the commands, and what the suites explicitly do not establish.
- **Browser research** — [`docs/research/`](docs/research): still-resolution limits, iOS behaviour, and INP/main-thread findings behind the trade-offs above.

## Known limitations

- Image-quality thresholds are initial values and may need tuning for different cameras and working conditions.
- Camera and torch capabilities vary by browser and device. On iOS Safari, still photos are limited to the live-preview resolution: WebKit's `ImageCapture` blob path fails, so the app grabs the preview frame at the negotiated (up to 3840×2160 ideal) stream size. This is not an instant video-frame snapshot: native still capture waits for the camera/browser round trip, and the iOS fallback waits about one second after priming video-to-canvas because drawing sooner can return a stale or blank frame.
- iOS Safari cannot reach full sensor resolution without leaving the app. A native `<input type="file" accept="image/*" capture>` would open the system camera and return a full-resolution photo, but it replaces the in-app preview, framing guide, live quality hints, and torch control, so this app keeps the in-app workflow and treats the resolution cap as a documented trade-off.
- Post-capture focus is measured on a native-resolution 512×512 center region rather than the whole frame. Downscaling a full frame re-sharpens soft pixels and reports every photo as good; the center region preserves real sensor detail. The stored photo itself is never cropped, downscaled, or re-encoded.
- Browsers report still-photo width and height maxima as independent ranges, not a list of valid pairs. The maximum pair may be rejected, and the browser does not expose every supported still mode; the app then uses the camera’s default still mode and displays the dimensions actually returned. It cannot promise the sensor’s theoretical maximum.
- On narrow layouts, the live video uses `object-fit: cover`, so the viewfinder can visually crop its edges; desktop contains the full frame. This CSS crop is not written into the photo: review uses `object-fit: contain` and shows the full decoded image. Native still photos can still have different sensor framing/aspect from preview, so the final photo may include more or less scene. Capturing the exact preview frame would cap resolution at the negotiated video-stream size, so the app favors the native still and lets users review it before annotation.
- Photos are stored locally for the current tab. Cleanup runs on a later visit and is best-effort; there is no export, archive, or server sync.
