# Annotation

Code: `src/components/organisms/image-annotation-editor.client.tsx`, `src/lib/annotations/keyboard.ts`, `src/lib/photo-drafts.ts`, `src/routes/annotate.tsx`.

## What we do

After review, the user goes to `/annotate` and draws rectangles on the photo. Each box gets a text label.

- Drawing and editing use `@annotorious/react` (tool: rectangle, drag to draw).
- The photo is shown whole, at its own aspect ratio, never cropped. Boxes use the photo's pixel coordinates, so they stay in place when the view resizes or zooms.
- Zoom: buttons (25%–400%) and pinch on touch screens. Drawing is paused while pinching.
- A label popup opens for the selected box. A label cannot be empty.
- A list of boxes sits beside the photo on wide screens and below it on small ones. Boxes are numbered in creation order, and the number shows on the photo and in the list. Sorting newest/oldest changes only the list order. If a box is deleted, later boxes renumber.
- Deleting a box that has a label asks for confirmation.
- Keyboard, with a list row focused: arrow keys move the box 10 px, Alt + arrow moves 1 px, Shift + arrow resizes, Enter edits the label, Delete removes it.

## Saving

- Photo, quality results and annotations are stored in the browser's IndexedDB (via Dexie). Nothing is sent to a server.
- Annotation changes are saved about 250 ms after the last edit. The page shows "Saving changes…" / "Changes saved for this session." / an error.
- Each tab has its own ID in `sessionStorage`. Reload and back/forward in the same tab restore the draft. A new tab starts fresh.
- On page hide, the tab's ID is queued for deletion in `localStorage`. The next time the app loads, queued drafts are removed after a 5 second grace period, as long as they aren't the current tab's. Drafts not updated for 30 days are also removed.
- "Retake photo" deletes the draft. "Back to capture" deletes it too, and asks first if any box has non-empty label text.
- Closing the tab or navigating away from `/annotate` shows the browser's native leave-page confirmation when any box has non-empty label text—the same condition as Back to capture. Empty or whitespace-only labels do not trigger it. Browser controls the prompt wording.

## Not done

Only rectangles. No export, accounts or sync.
