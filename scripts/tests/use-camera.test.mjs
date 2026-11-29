import assert from "node:assert/strict";
import test from "node:test";
import {
	getMaxPhotoResolution,
	mapCameraError,
	photoResolutionCandidates,
} from "@/hooks/use-camera.ts";

test("falls back through smaller still-photo shapes when the maximum is rejected", () => {
	assert.deepEqual(
		photoResolutionCandidates({
			imageWidth: { max: 4032 },
			imageHeight: { max: 3024 },
		}),
		[
			{ width: 4032, height: 3024 },
			{ width: 4032, height: 2268 },
			{ width: 2016, height: 1512 },
		],
	);
	// Height never exceeds the reported maximum, and duplicates collapse.
	assert.deepEqual(
		photoResolutionCandidates({
			imageWidth: { max: 4000 },
			imageHeight: { max: 1000 },
		}),
		[
			{ width: 4000, height: 1000 },
			{ width: 2000, height: 500 },
		],
	);
	assert.deepEqual(photoResolutionCandidates(undefined), []);
	assert.deepEqual(
		photoResolutionCandidates({
			imageWidth: { max: 0 },
			imageHeight: { max: 0 },
		}),
		[],
	);
});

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
