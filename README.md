<p align="center">
  <img src="public/favicon.svg" alt="Annotarama logo" width="72" height="72" />
</p>

# Annotarama

Browser-based photo capture and annotation for documenting what needs attention. Check photo quality, add labeled boxes, and return to drafts after refresh. Data stays in the current tab's browser storage; no account required. Scope: [`PRODUCT.md`](PRODUCT.md) and [`docs/OBJECTIVES.md`](docs/OBJECTIVES.md).

## Setup

Requires Node.js 22+ and pnpm 12.

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

Open `/capture` on `localhost` to use the camera; camera access requires `localhost` or HTTPS.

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

Deploy: enable **Settings → Pages → GitHub Actions**. Pushes to `main` build and deploy to <https://shanvit7.github.io/annotarama/>.

## Implementation decisions

### Tech stack

- React 19, TanStack Start / Router, Vite 8, and TypeScript.
- Tailwind CSS 4 for styling; [`DESIGN.md`](DESIGN.md) defines visual tokens and direction.
- Annotorious handles rectangle editing; Dexie stores drafts in IndexedDB.
- Routes live in `src/routes/`; reusable UI lives in `src/components/`; camera and capture logic lives in `src/lib/camera/` and `src/hooks/use-camera.ts`.

### Quality gates and testing

- `pnpm test` covers focused logic; `pnpm test:e2e` exercises browser camera, annotation, and restore flows.
- `pnpm check`, `pnpm typecheck`, `pnpm knip`, and `pnpm build` run locally and in CI for pull requests to `main`.
- CodeQL runs on pull requests and weekly. React Doctor reports advisory diagnostics; GitHub Pages deploys after a successful build.

### Camera, torch, and quality

- Capture prefers the camera's native still photo, requesting advertised maximum dimensions; if unavailable, it falls back to a preview frame. Actual photo dimensions are shown.
- Torch appears only when supported and reflects reported camera state. Camera interruptions stop capture cleanly and prompt the user to restart.
- Live quality checks are advisory and never block capture. Focus, lighting, movement, resolution, and file-size checks use heuristic thresholds; details and caveats: [`docs/notes/quality-assessment.md`](docs/notes/quality-assessment.md).
- Capture trade-offs and behavior: [`docs/notes/image-capture.md`](docs/notes/image-capture.md), [`docs/decisions/capture-encoding.md`](docs/decisions/capture-encoding.md), and [`docs/research/`](docs/research).

### Annotations and storage

- Draw, select, move, resize, label, and delete rectangular marks. Drafts save locally and restore after refresh in the same tab.
- Closing a tab queues cleanup for a later visit; 30-day expiry is a fallback. Storage is local only—no account, sync, or export. Details: [`docs/decisions/annotation-editor.md`](docs/decisions/annotation-editor.md).

### UI

- [`PRODUCT.md`](PRODUCT.md) defines users, product scope, plain-language principles, and confirmed capabilities; it is the constraint on UI work.
- UI decisions follow the Impeccable workflow and Atomic Design guidance. Tailwind utilities implement components; [`DESIGN.md`](DESIGN.md) documents palette, typography, tokens, and visual direction.
- Responsive layouts prioritize the camera and captured image, with touch-friendly annotation controls and clear feedback across screen sizes.

## Demo

- Hosted: <https://shanvit7.github.io/annotarama/>. Open `/capture`; camera requires HTTPS or `localhost`.
- Local: run `pnpm dev`, then open `/capture`.

## Technical notes

Short summaries below link to implementation rationale, trade-offs, and test limits.

- **Capture** — [`docs/notes/image-capture.md`](docs/notes/image-capture.md) and [`docs/decisions/capture-encoding.md`](docs/decisions/capture-encoding.md): native still capture, preview fallback, and encoding behavior.
- **Quality** — [`docs/notes/quality-assessment.md`](docs/notes/quality-assessment.md) and [`docs/decisions/live-camera-quality.md`](docs/decisions/live-camera-quality.md): metrics, thresholds, and calibration limits.
- **Annotations** — [`docs/notes/annotation.md`](docs/notes/annotation.md) and [`docs/decisions/annotation-editor.md`](docs/decisions/annotation-editor.md): editing, alignment, persistence, and cleanup.
- **Testing** — [`docs/notes/testing.md`](docs/notes/testing.md): suite coverage and what tests do not establish.
- **Browser research** — [`docs/research/`](docs/research): camera resolution, browser behavior, and performance findings.

## Known limitations

- Quality hints are estimates. They can miss blur or poor lighting, or warn about a good photo; use them as guidance, not a guarantee.
- Some browsers and cameras cannot take a higher-resolution photo in the app. In that case, the saved photo comes from the preview and may show less detail.
- Taking a photo can take a few seconds, and the saved photo may show a different view than the preview. Check it before adding marks.
- Camera access and torch depend on your device and browser; torch may not be available.
- Photos and marks are saved in this browser, not online. Closing the tab queues them for cleanup on your next visit; old drafts are removed after 30 days. There is no export or online backup.
