# Agent instructions

## Code style

- Never use `any`, `as any`, or `@ts-ignore` to silence a type error; give the value a real type (`unknown` plus a narrowing guard, a generic parameter, or a discriminated union). Biome's `suspicious/noExplicitAny` is an error, so `pnpm check` enforces it across `src/`, `e2e/`, and `scripts/`. Follow `.agents/skills/typescript-advanced-types/SKILL.md` when a shape needs generics, conditional, mapped, or template-literal types instead of a wide catch-all.
- Use `const` arrow functions; do not use function declarations. Never use `var`; use template literals for interpolation and strict equality (`===`/`!==`). Do not rewrite untouched scaffold only to change syntax style.
- Use the configured `@/` alias for project-local imports under `src/`, including Node unit tests; avoid relative imports between handwritten app modules. Leave generated imports (such as `src/routeTree.gen.ts`) relative when required. Keep TypeScript imports extensionless and follow this repo's Biome formatting.
- Keep Node unit tests in `scripts/tests/` (not `src/`); keep browser end-to-end tests in `e2e/`. Node-run unit tests resolve `@/` through `scripts/node-alias.mjs`, loaded by the `test` script via `--import`; do not switch source files to relative imports to satisfy the test runner.
- Style React UI with Tailwind utilities directly in `className`; do not add one-off component or page selectors to `src/styles.css`.
- Keep `src/styles.css` for Tailwind setup, `@theme` tokens, global resets, and behavior Tailwind cannot express cleanly (such as keyframes and reduced-motion handling).
- Do not use CSS `px` units for dimensions. Prefer Tailwind spacing/size utilities (`h-32`, `px-4`, `mx-8`); when an arbitrary value is necessary, use `rem`, `em`, or a fluid unit.
- Do not use inline `style` props for static presentation. Reuse existing theme tokens; do not introduce duplicate styling systems.

## Logging

- Use `@/lib/logger` for application logging; do not call `console` in application modules. `src/lib/logger.ts` owns console access. Node CLI and test scripts may write intentional command output to `console`.

## Environment variables

- Read `import.meta.env` only in `src/lib/constants.ts`. Export a named constant from there and import it everywhere else; do not read env inline in any other application module. `process.env` is reserved for build/test tool configuration (for example, `vite.config.ts` and `playwright.config.ts`), not application modules.
- Derive related values from the existing constant instead of re-reading env or hardcoding. `APP_BASE_PATH`, `APP_FAVICON_URL`, and `APP_SITE_URL` all derive from `APP_BASE_URL` in that file.
- Node scripts derive site data from build output, not env: `scripts/generate-seo-files.mjs` reads the site URL from the prerendered canonical tag.

## Component architecture

- Group related React state in an object when values form one cohesive snapshot and commonly change together; keep independent or derived values separate. Use functional updates when patching object state to avoid stale values and overwriting sibling fields.
- Follow `.agents/skills/atomic-design-fundamentals/SKILL.md`: treat design tokens as quarks, reusable controls as atoms, and compose components upward; routes should use reusable components instead of embedding them.
- Define event handlers as named `const handleX = (...) => ...` inside the component and pass them by reference (`onClick={handleClose}`). Do not inline arrow functions in JSX props. When a handler needs an item from a list, pick one shape and stay consistent: either a factory (`handleSortChange(order)` returning a handler) or a named local const declared inside the `.map` callback, keeping the JSX attributes clean.

## Naming

- Use kebab-case for JavaScript/TypeScript filenames and directories; Biome enforces this with `style/useFilenamingConvention`.
- Keep JavaScript/TypeScript identifiers syntactically valid: camelCase for variables, functions, and properties; PascalCase for React components and types. Hyphens are not valid in unquoted identifiers.
- Preserve framework-required filename exceptions such as TanStack Router's `src/routes/__root.tsx`.

## Workflow

- Read the relevant code, `PRODUCT.md`, `docs/OBJECTIVES.md`, and this file before making changes; keep edits small and run the relevant checks.
- Treat documented objectives as the scope contract: do not invent or add capabilities based on assumptions. Flag gaps or conflicts and ask before expanding scope, unless the user explicitly approves the expansion.
- Do not commit changes unless user explicitly asks.
