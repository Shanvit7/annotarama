import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const basePath = process.env.VITE_BASE_PATH || "/";
const routerBasePath = basePath.replace(/\/$/, "") || "/";

const config = defineConfig({
	base: basePath,
	resolve: { tsconfigPaths: true },
	// Loaded by a head script, outside Start's dependency scan.
	optimizeDeps: { include: ["react-scan"] },
	plugins: [
		tanstackStart({
			router: { basepath: routerBasePath },
			// GitHub Pages serves 404.html for unknown paths.
			pages: [{ path: "/404" }],
			prerender: { enabled: true, crawlLinks: true },
		}),
		viteReact(),
		tailwindcss(),
	],
	// Prerender fetches the Vite preview server over HTTP; pinning the host
	// keeps that URL on IPv4 so CI runners without a usable ::1 loopback
	// cannot time out on `fetch failed`.
	preview: { host: "127.0.0.1" },
});

export default config;
