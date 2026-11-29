# Annotation approach

Implementation: `src/components/organisms/image-annotation-editor.client.tsx`, `src/components/organisms/image-annotation-editor/`, `src/hooks/use-photo-zoom.ts`, `src/lib/annotations/`, `src/lib/photo-drafts.ts`.

## Model and rendering decisions

- `@annotorious/react` owns the annotation model and standard draw/select/resize interactions. The app stores its `ImageAnnotation` records directly instead of maintaining a second, app-specific geometry format.
- Rectangle geometry is in the photo's coordinate space, using the decoded image width and height. The photo keeps its aspect ratio and is never cropped; resizing or zooming changes only its display size. This keeps stored boxes independent of viewport dimensions.
- Touch pinch-zoom and touch dragging are separate interactions. Pinching temporarily disables drawing; the custom touch-drag handler translates screen movement back into photo coordinates and clamps the box to image bounds.
- Annotation numbers are derived from array order, not stored as part of a box. Sorting changes the list and marker presentation only; deleting a box renumbers the remaining boxes. This avoids persisted numbering becoming stale after edits.
- The editor is split by responsibility: `usePhotoZoom` handles sizing/zoom, `TouchAnnotationDrag` handles touch movement, `AnnotationList` handles list and keyboard actions, `AnnotationLabelForm` edits labels, and `AnnotationDraftSync` coordinates save and leave-page behavior.

## Editing behavior

- A box is a rectangle; its label is a `commenting` body on the annotation. The label editor requires non-empty text, while unlabeled boxes remain valid during drawing.
- Deleting a labeled box asks for confirmation. After removal, focus moves to the next row, previous row, or list heading so keyboard users keep a predictable position.
- With a list row focused: arrows move by 10 photo pixels, Alt + arrow moves by 1, Shift + arrow resizes, Enter edits the label, and Delete removes the box. Movement and resizing stay within photo bounds.
- Labels are trimmed when deciding whether they count as meaningful text. Leaving the editor warns only when at least one label has non-whitespace text; unlabeled boxes alone do not trigger the warning.

## Persistence decisions

- Dexie stores the captured photo, quality results, stage, and full annotation array in browser IndexedDB. There is no server write, account, or cross-device sync. Keeping geometry and its image together avoids a remote identity or synchronization dependency for this workflow.
- Annotation create/update/delete events schedule a full-array snapshot 250 ms after the latest edit. `pagehide` requests a save immediately. The status indicator reflects saving, success, or failure.
- Saves are serialized per draft so a slower earlier write cannot finish after and overwrite a newer snapshot. Each IndexedDB transaction rereads the draft and changes only its annotations and update time, preserving photo and quality fields.
- A session ID in `sessionStorage` scopes a draft to a tab and is reused for reload/back-forward navigation. Closing a tab queues deletion in `localStorage`; the next app visit removes queued drafts after a five-second grace period, except the current tab's draft. Drafts older than 30 days are a fallback cleanup. Browser shutdown may interrupt page-close work, so deletion is best-effort.
- Retake and Back to capture explicitly delete the current draft. Closing the tab or navigating away uses the browser's native leave-page warning when meaningful labels exist; browser controls its wording.

## Deliberate limits

Only rectangular boxes and text labels are supported. There is no export, server persistence, account, or synchronization. Annotation geometry and labels survive refresh in the same tab, but are not a long-term archive; tab-close cleanup and 30-day expiry are intentional lifecycle rules.

Related: [Technology choices](technology-choices.md).
