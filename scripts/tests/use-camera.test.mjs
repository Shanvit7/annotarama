import assert from "node:assert/strict";
import test from "node:test";
import { getMaxPhotoResolution, mapCameraError } from "@/hooks/use-camera.ts";

test("maps denied camera permission to a recoverable error", () => {
	const error = Object.assign(new Error("denied"), { name: "NotAllowedError" });

	assert.equal(mapCameraError(error).code, "permission-denied");
});

test("maps missing camera devices", () => {
	const error = Object.assign(new Error("missing"), { name: "NotFoundError" });

	assert.equal(mapCameraError(error).code, "camera-not-found");
});

test("maps unknown errors without losing recovery guidance", () => {
	assert.match(mapCameraError(new Error("unexpected")).message, /try again/i);
});

test("uses maximum advertised native still-photo dimensions", () => {
	assert.deepEqual(
		getMaxPhotoResolution({
			imageWidth: { max: 4032 },
			imageHeight: { max: 3024 },
		}),
		{ width: 4032, height: 3024 },
	);
	assert.equal(getMaxPhotoResolution(undefined), null);
	assert.equal(
		getMaxPhotoResolution({ imageWidth: { max: 0 }, imageHeight: { max: 0 } }),
		null,
	);
});
