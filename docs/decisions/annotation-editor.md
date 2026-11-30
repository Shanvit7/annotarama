# Image annotation editor

## Decision

Use `@annotorious/react` 3.10.0 for drawing and editing rectangular boxes. It supplies the image overlay, selection, move, resize, and annotation events. Photos are ordinary images, so OpenSeadragon is not needed.

## Setup

The dependency is already in `package.json`; install it with `pnpm install`. `src/components/organisms/image-annotation-editor.tsx` lazy-loads the browser-only editor in `src/components/organisms/image-annotation-editor.client.tsx`.

## Implementation

- `src/components/organisms/camera-capture/` shows the captured photo and editor workspace. Wide and short-landscape screens place the inspector beside the photo; portrait phones place it below.
- `ImageAnnotator` uses rectangle drawing. On desktop, dragging empty space draws a box; select a box before moving or resizing it. On touch, `TouchAnnotationDrag` lets users move a box directly; tap first to select and resize.
- The photo and annotation overlay share an aspect-ratio-preserving container. Stored geometry uses photo coordinates, so resizing and zooming do not move boxes out of alignment. Fit shows the full image; zoom controls and pinch zoom enlarge it.
- The annotation list supports selection, keyboard navigation, editing, and deletion. Newest/Oldest sort changes list and marker order; numbers follow that order, so deleting or sorting can renumber boxes.
- `ImageAnnotationPopup` edits a box's `commenting` label. Text is trimmed when saved. Deleting a labeled box asks for confirmation; focus moves to a nearby list item afterward.
- `src/lib/photo-drafts.ts` stores the photo, dimensions, quality result, and annotations in IndexedDB. Annotation saves debounce by 250 ms and flush on `pagehide`. Writes are serialized so an older save cannot overwrite a newer one.
- Draft IDs are scoped to a tab using `sessionStorage`. Closing a tab queues draft deletion in `localStorage`; the next visit processes it after five seconds. A 30-day expiry cleans up missed close events. Browser shutdown can interrupt cleanup, so it is best-effort.
- The browser's native leave-page confirmation appears when any label contains non-whitespace text. Unlabeled boxes do not trigger it. Reload shortcuts the page can detect suppress the prompt; toolbar reloads may still show it.

## Limits

- Boxes are rectangular and labels are text. There is no polygon or freehand drawing, export, account, server storage, or sync.
- Drafts are temporary, local to one tab, and removed after retake, queued tab cleanup, or 30-day expiry.

## Validation

Run before release:

```sh
pnpm test
pnpm check
pnpm typecheck
pnpm build
```

Node and Playwright tests cover camera errors, quality analysis, annotation keyboard behavior and save ordering, capture/retake, editing, same-tab restore, and draft cleanup. See [`docs/notes/testing.md`](../notes/testing.md) for coverage and gaps. Ego Browser uses a synthetic camera; it does not replace testing touch behavior on a physical device.

For a manual touch-device check, capture a photo, draw a box, move and resize it, then refresh and confirm the photo and annotations return in the same tab. Try leaving with and without a label to verify the browser prompt.
