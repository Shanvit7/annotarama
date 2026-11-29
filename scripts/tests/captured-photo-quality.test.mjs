import assert from "node:assert/strict";
import test from "node:test";
import { assessCapturedPhoto } from "@/lib/camera/captured-photo-quality.ts";

const stubGlobal = (t, key, value) => {
	const original = Object.getOwnPropertyDescriptor(globalThis, key);
	Object.defineProperty(globalThis, key, {
		configurable: true,
		writable: true,
		value,
	});
	t.after(() => {
		if (original) Object.defineProperty(globalThis, key, original);
		else delete globalThis[key];
	});
};

test("assesses saved-image pixels and closes decoded bitmap", async (t) => {
	let closed = false;
	let imageOptions;
	stubGlobal(t, "createImageBitmap", async (_photo, options) => {
		imageOptions = options;
		return { width: 4, height: 4, close: () => (closed = true) };
	});
	const rgba = new Uint8ClampedArray(4 * 4 * 4);
	for (let i = 0; i < rgba.length; i += 4) {
		rgba[i] = 120;
		rgba[i + 1] = 120;
		rgba[i + 2] = 120;
		rgba[i + 3] = 255;
	}
	stubGlobal(t, "document", {
		createElement: () => ({
			getContext: () => ({
				drawImage: () => {},
				getImageData: () => ({ data: rgba }),
			}),
		}),
	});

	assert.deepEqual(await assessCapturedPhoto(new Blob()), {
		focus: "poor",
		lighting: "good",
		lightingDirection: "balanced",
		stability: "unknown",
	});
	assert.deepEqual(imageOptions, { imageOrientation: "from-image" });
	assert.equal(closed, true);
});

test("reuses the native capture bitmap instead of decoding the JPEG again", async (t) => {
	let closed = false;
	stubGlobal(t, "createImageBitmap", async () => {
		throw new Error("should reuse the captured bitmap");
	});
	stubGlobal(t, "document", {
		createElement: () => ({
			getContext: () => ({
				drawImage: () => {},
				getImageData: () => ({ data: new Uint8ClampedArray(4 * 4 * 4) }),
			}),
		}),
	});
	const bitmap = {
		width: 4,
		height: 4,
		close: () => (closed = true),
	};

	await assessCapturedPhoto(new Blob(), bitmap);
	assert.equal(closed, true);
});

test("classifies deterministic sharp, blurred, and dark saved-photo pixels", async (t) => {
	const width = 32;
	const height = 32;
	const rgba = new Uint8ClampedArray(width * height * 4);
	let closed = false;
	stubGlobal(t, "createImageBitmap", async () => ({
		width,
		height,
		close: () => (closed = true),
	}));
	stubGlobal(t, "document", {
		createElement: () => ({
			getContext: () => ({
				drawImage: () => {},
				getImageData: () => ({ data: rgba }),
			}),
		}),
	});
	const assess = async (pixel) => {
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const i = y * width + x;
				const value = pixel(x, y);
				rgba.set([value, value, value, 255], i * 4);
			}
		}
		closed = false;
		const result = await assessCapturedPhoto(new Blob());
		assert.equal(closed, true);
		return result;
	};

	assert.deepEqual(await assess((x, y) => ((x + y) % 2 === 0 ? 80 : 160)), {
		focus: "good",
		lighting: "good",
		lightingDirection: "balanced",
		stability: "unknown",
	});
	assert.deepEqual(await assess((x) => 80 + Math.floor(x / 2) * 4), {
		focus: "poor",
		lighting: "good",
		lightingDirection: "balanced",
		stability: "unknown",
	});
	assert.deepEqual(await assess((x, y) => ((x + y) % 2 === 0 ? 10 : 30)), {
		focus: "good",
		lighting: "poor",
		lightingDirection: "dark",
		stability: "unknown",
	});
});

test("returns unknown checks when saved image cannot be decoded", async (t) => {
	stubGlobal(t, "createImageBitmap", async () => {
		throw new Error("decode failed");
	});

	assert.deepEqual(await assessCapturedPhoto(new Blob()), {
		focus: "unknown",
		lighting: "unknown",
		lightingDirection: "unknown",
		stability: "unknown",
	});
});
