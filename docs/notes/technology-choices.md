# Technology choices

These are implementation rationales for the technologies currently in use—not claims that they are the only suitable options.

| Technology | Why it was chosen here | Where it is used |
| --- | --- | --- |
| **Annotorious** | Reuse existing rectangle drawing, selection, and resize behavior instead of implementing geometry editing and its edge cases from scratch. Keep its annotation records as the persisted data model rather than translating to a second model. | `src/components/organisms/image-annotation-editor/`, `src/lib/annotations/` |
| **Dexie / IndexedDB** | IndexedDB persists photo `Blob`s, quality results, and annotations locally, so a refresh does not force users to recapture a photo or redraw their annotations. Dexie provides a typed API and transactions over the lower-level IndexedDB API. The active tab's draft ID is in `sessionStorage` so refresh/back-forward can restore that tab's draft. A tiny pending-deletion marker is in `localStorage` because it must survive tab close and be read on the next visit; photo and annotation data are never stored there. | `src/lib/photo-drafts.ts` |
| **Web Workers** | Run saved-photo pixel analysis and fallback image encoding away from the UI thread, reducing the chance that canvas work blocks editing or capture controls. Workers are used when browser support allows; main-thread fallbacks keep those workflows available otherwise. Native still-photo JPEGs are kept unchanged and do not go through the fallback encoder. | `src/lib/worker/`, `src/lib/camera/captured-photo-quality.ts` |
| **TanStack Start / Router** | Use an opinionated React framework alternative to Next.js, with file-based routing that keeps route structure discoverable as the app grows. Its typed routes reduce path mistakes; Start's Vite plugin generates the route tree and prerenders linked pages for static hosting. | `src/routes/`, `src/router.tsx`, `vite.config.ts` |
| **Betterlytics** | Add production visibility beyond local logs: client runtime errors, console errors, and Web Vitals provide signals about failures and real-user performance after deployment. It is initialized only outside development to avoid collecting development noise. | `src/routes/__root.tsx` |
| **Playwright** | Test complete browser workflows that depend on camera APIs, IndexedDB, touch input, and navigation—not just isolated functions. A synthetic camera makes capture behavior reproducible in CI; user-agent and capability fixtures cover selected browser-specific fallbacks. | `e2e/`, `playwright.config.ts` |

## Scope and limits

- IndexedDB is local to the browser; it is not backup, account storage, or cross-device sync.
- Playwright is configured for Desktop Chrome. Synthetic fixtures test selected browser differences, but do not replace testing on real devices and browsers.
- Worker availability varies by browser. The main-thread fallback favors compatibility over guaranteeing uninterrupted UI responsiveness on every device.
