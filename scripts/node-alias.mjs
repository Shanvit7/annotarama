// Lets plain `node --test` resolve the `@/` alias used across src/.
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const srcDir = new URL("../src/", import.meta.url);

const isFile = (url) => {
	try {
		return statSync(fileURLToPath(url)).isFile();
	} catch {
		return false;
	}
};

const resolveAlias = (path) => {
	for (const candidate of [
		path,
		`${path}.ts`,
		`${path}.tsx`,
		`${path}/index.ts`,
	]) {
		const url = new URL(candidate, srcDir);
		if (isFile(url)) return url.href;
	}
};

registerHooks({
	resolve: (specifier, context, nextResolve) => {
		if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
		const url = resolveAlias(specifier.slice(2));
		return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
	},
});
