import assert from "node:assert/strict";
import { test } from "node:test";
import {
	analysisSize,
	analyzeGray,
	assessPhoto,
	classifyQuality,
	combineCapturedMetrics,
	createQualityFilter,
	NATIVE_FOCUS_THRESHOLDS,
	nativeCropRect,
	overallStatus,
	qualitySuggestion,
	rgbaToGray,
	sceneMotion,
	unknownChecks,
} from "@/lib/camera/quality.ts";

const { startLiveQuality } = await import(
	"@/lib/camera/live-quality-sampler.ts"
);
const balanced = {
	meanLuma: 120,
	darkFraction: 0,
	brightFraction: 0,
	laplacianVariance: 200,
};
const classify = (patch = {}, motion = 0) =>
	classifyQuality({ ...balanced, ...patch }, motion);
const goodPhotoQuality = {
	focus: "good",
	lighting: "good",
	lightingDirection: "balanced",
};

test("photo assessment applies resolution and file-size thresholds", () => {
	assert.deepEqual(
		assessPhoto({
			width: 999,
			height: 1000,
			bytes: 100_000,
			quality: goodPhotoQuality,
		}),
		{
			resolution: "poor",
			fileSize: "good",
			overall: "poor",
			advice:
				"Low resolution — use a higher-resolution camera for more detail.",
		},
	);
	assert.equal(
		assessPhoto({
			width: 1000,
			height: 1000,
			bytes: 100_000,
			quality: goodPhotoQuality,
		}).overall,
		"warning",
	);
	assert.equal(
		assessPhoto({
			width: 1414,
			height: 1414,
			bytes: 100_000,
			quality: goodPhotoQuality,
		}).resolution,
		"warning",
	);
	assert.deepEqual(
		assessPhoto({
			width: 1415,
			height: 1415,
			bytes: 99_999,
			quality: goodPhotoQuality,
		}),
		{
			resolution: "good",
			fileSize: "warning",
			overall: "warning",
			advice: "File is unusually small — check image detail before annotating.",
		},
	);
	assert.deepEqual(
		assessPhoto({
			width: 2000,
			height: 1500,
			bytes: 100_000,
			quality: goodPhotoQuality,
		}),
		{
			resolution: "good",
			fileSize: "good",
			overall: "good",
			advice: null,
		},
	);
});

test("saved-photo assessment combines image sharpness and lighting", () => {
	const details = { width: 2000, height: 1500, bytes: 250_000 };
	assert.equal(
		assessPhoto({ ...details, quality: goodPhotoQuality }).overall,
		"good",
	);
	assert.equal(
		assessPhoto({
			...details,
			quality: { ...goodPhotoQuality, lighting: "warning" },
		}).overall,
		"warning",
	);
	assert.equal(
		assessPhoto({
			...details,
			quality: { ...goodPhotoQuality, focus: "poor" },
		}).overall,
		"poor",
	);
	assert.equal(assessPhoto({ ...details, quality: null }).overall, "unknown");
});

test("invalid photo dimensions and byte counts return unknown assessment", () => {
	assert.equal(
		assessPhoto({ width: 0, height: 100, bytes: 100 }).overall,
		"unknown",
	);
	assert.equal(
		assessPhoto({ width: 100, height: 100, bytes: -1 }).overall,
		"unknown",
	);
});

test("aspect ratio, longest-side cap, no upscaling, rounded luma", () => {
	assert.deepEqual(analysisSize(1920, 1080), { width: 320, height: 180 });
	assert.deepEqual(analysisSize(1080, 1920), { width: 180, height: 320 });
	assert.deepEqual(analysisSize(40, 30), { width: 40, height: 30 });
	const gray = new Uint8Array(3);
	rgbaToGray(
		new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]),
		gray,
	);
	assert.deepEqual([...gray], [76, 150, 29]);
});

test("uniform frames, clipping proxies, insufficient and invalid dimensions", () => {
	assert.deepEqual(analyzeGray(new Uint8Array(9).fill(120), 3, 3), {
		...balanced,
		laplacianVariance: 0,
	});
	assert.equal(analyzeGray(new Uint8Array(4), 2, 2).laplacianVariance, null);
	for (const [width, height] of [
		[0, 0],
		[-1, 4],
		[2, 3],
		[1.5, 2],
		[NaN, 2],
	]) {
		assert.equal(analyzeGray(new Uint8Array(4), width, height), null);
	}
	const metrics = analyzeGray(new Uint8Array([0, 15, 16, 239, 240, 255]), 3, 2);
	assert.equal(metrics.darkFraction, 2 / 6);
	assert.equal(metrics.brightFraction, 2 / 6);
});

test("exposure comes from the whole frame while sharpness stays native", () => {
	// A dark subject in a bright room: the centre crop is dark, the frame is not.
	const cropSample = {
		meanLuma: 24,
		darkFraction: 0.86,
		brightFraction: 0,
		laplacianVariance: 1500,
	};
	const frameSample = {
		meanLuma: 150,
		darkFraction: 0.02,
		brightFraction: 0.05,
		laplacianVariance: 35,
	};
	const merged = combineCapturedMetrics(cropSample, frameSample);
	assert.deepEqual(merged, {
		meanLuma: 150,
		darkFraction: 0.02,
		brightFraction: 0.05,
		laplacianVariance: 1500,
	});
	const verdict = classifyQuality(merged, null, NATIVE_FOCUS_THRESHOLDS);
	assert.equal(verdict.lighting, "good");
	assert.equal(verdict.focus, "good");
});

test("object silhouette is not labeled possibly blurry for lacking text-like texture", () => {
	const size = 512;
	const object = new Uint8Array(size * size).fill(150);
	for (let y = 90; y < 422; y++) {
		for (let x = 100; x < 412; x++) object[y * size + x] = 80;
	}
	const metrics = analyzeGray(object, size, size);
	assert.ok(metrics.laplacianVariance > 25);
	assert.equal(
		classifyQuality(metrics, null, NATIVE_FOCUS_THRESHOLDS).focus,
		"warning",
	);
});

test("still photos are judged on native pixels, not a downscaled frame", () => {
	const width = 4000;
	const height = 3000;
	const crop = nativeCropRect(width, height);
	assert.deepEqual(crop, { sx: 1744, sy: 1244, width: 512, height: 512 });
	assert.deepEqual(nativeCropRect(300, 200), {
		sx: 50,
		sy: 0,
		width: 200,
		height: 200,
	});

	// Same 512px checkered scene at 1:1, one sharp and one softened over 8px.
	const size = 512;
	const scene = new Float32Array(size * size);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			scene[y * size + x] = ((x >> 5) + (y >> 5)) % 2 === 0 ? 210 : 60;
		}
	const soften = (radius) => {
		const out = new Uint8Array(size * size);
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				let sum = 0;
				let count = 0;
				for (let dy = -radius; dy <= radius; dy += 2)
					for (let dx = -radius; dx <= radius; dx += 2) {
						const sy = Math.min(size - 1, Math.max(0, y + dy));
						const sx = Math.min(size - 1, Math.max(0, x + dx));
						sum += scene[sy * size + sx];
						count++;
					}
				out[y * size + x] = Math.round(sum / count);
			}
		return out;
	};
	const sharpMetrics = analyzeGray(soften(0), size, size);
	const softMetrics = analyzeGray(soften(8), size, size);

	assert.equal(
		classifyQuality(sharpMetrics, null, NATIVE_FOCUS_THRESHOLDS).focus,
		"good",
	);
	assert.notEqual(
		classifyQuality(softMetrics, null, NATIVE_FOCUS_THRESHOLDS).focus,
		"good",
	);
	// A downsample keeps the same soft scene looking sharp: the old false pass.
	assert.equal(classifyQuality(softMetrics, null).focus, "good");
});

test("synthetic edge has greater Laplacian variance than a blurred edge", () => {
	const sharp = new Uint8Array(81);
	const soft = new Uint8Array(81);
	for (let y = 0; y < 9; y++)
		for (let x = 0; x < 9; x++) {
			sharp[y * 9 + x] = x < 4 ? 30 : 220;
			soft[y * 9 + x] = Math.round(30 + (190 * x) / 8);
		}
	assert.ok(
		analyzeGray(sharp, 9, 9).laplacianVariance >
			analyzeGray(soft, 9, 9).laplacianVariance,
	);
});

test("scene motion rejects missing/invalid history and ignores exposure and noise", () => {
	const width = 32;
	const frame = Uint8Array.from({ length: width * 24 }, (_, i) =>
		Math.floor((i % width) / 8) % 2 ? 80 : 160,
	);
	assert.equal(sceneMotion(frame, null, width, 200), null);
	assert.equal(sceneMotion(frame, new Uint8Array(2), width, 200), null);
	assert.equal(
		sceneMotion(new Uint8Array(), new Uint8Array(), width, 200),
		null,
	);
	for (const invalid of [0, -1, 1.5, 7, NaN])
		assert.equal(sceneMotion(frame, frame, invalid, 200), null);
	assert.equal(sceneMotion(frame, frame.slice(), width, 200), 0);
	const exposureNoise = frame.map((value, i) => value + 18 + (i % 2 ? 6 : -6));
	assert.equal(sceneMotion(exposureNoise, frame, width, 200), 0);
	const moved = Uint8Array.from(frame, (_, i) => frame[(i + 8) % frame.length]);
	const quickMotion = sceneMotion(moved, frame, width, 200);
	assert.equal(classify({}, quickMotion).stability, "poor");
	assert.equal(sceneMotion(moved, frame, width, 1_000), quickMotion / 5);
	assert.equal(sceneMotion(moved, frame, width, 0), null);
	// Non-multiple block dimensions still account for every pixel.
	assert.equal(
		sceneMotion(
			new Uint8Array(35).fill(138),
			new Uint8Array(35).fill(120),
			5,
			200,
		),
		0,
	);
});

test("high movement recovers after holding still through exposure/noise changes", () => {
	const filter = createQualityFilter();
	const width = 32;
	let previous = Uint8Array.from({ length: width * 24 }, (_, i) =>
		Math.floor((i % width) / 8) % 2 ? 80 : 160,
	);
	const moved = Uint8Array.from(
		previous,
		(_, i) => previous[(i + 8) % previous.length],
	);
	assert.equal(
		filter(balanced, sceneMotion(moved, previous, width, 200)).stability,
		"poor",
	);
	previous = moved;
	let result;
	for (let i = 0; i < 16; i++) {
		const next = moved.map(
			(value, j) => value + (i % 2 ? 18 : 0) + (j % 2 ? 6 : -6),
		);
		result = filter(balanced, sceneMotion(next, previous, width, 200));
		previous = next;
	}
	assert.equal(result.stability, "good");
});

test("focus, lighting and stability threshold boundaries", () => {
	for (const [value, expected] of [
		[59.9, "poor"],
		[60, "warning"],
		[150, "warning"],
		[150.1, "good"],
		[null, "unknown"],
	]) {
		assert.equal(classify({ laplacianVariance: value }).focus, expected);
	}
	for (const [value, expected] of [
		[39.9, "poor"],
		[40, "warning"],
		[59.9, "warning"],
		[60, "good"],
		[195, "good"],
		[195.1, "warning"],
		[220, "warning"],
		[220.1, "poor"],
	]) {
		assert.equal(classify({ meanLuma: value }).lighting, expected);
	}
	for (const field of ["darkFraction", "brightFraction"])
		for (const [value, expected] of [
			[0.099, "good"],
			[0.1, "warning"],
			[0.25, "warning"],
			[0.251, "poor"],
		]) {
			assert.equal(classify({ [field]: value }).lighting, expected);
		}
	for (const [value, expected] of [
		[null, "unknown"],
		[2.99, "good"],
		[3, "warning"],
		[8, "warning"],
		[8.01, "poor"],
	]) {
		assert.equal(classify({}, value).stability, expected);
	}
});

test("lighting direction, worst severity, overall ordering and guidance priority", () => {
	assert.equal(classify({ meanLuma: 20 }).lightingDirection, "dark");
	assert.equal(classify({ meanLuma: 230 }).lightingDirection, "bright");
	const mixed = classify({ darkFraction: 0.3, brightFraction: 0.2 });
	assert.equal(mixed.lighting, "poor");
	assert.equal(mixed.lightingDirection, "mixed");
	assert.match(qualitySuggestion(mixed, true, false), /glare and deep shadows/);
	assert.match(
		qualitySuggestion(classify({ meanLuma: 20 }), true, false),
		/torch/,
	);
	assert.doesNotMatch(
		qualitySuggestion(classify({ meanLuma: 20 }), false, false),
		/torch/,
	);
	assert.doesNotMatch(
		qualitySuggestion(classify({ meanLuma: 20 }), true, true),
		/torch/,
	);
	assert.match(
		qualitySuggestion({ ...mixed, stability: "poor" }, false, false),
		/scene movement/,
	);
	assert.match(
		qualitySuggestion({ ...mixed, stability: "warning" }, false, false),
		/glare/,
	);
	assert.equal(overallStatus(unknownChecks), "unknown");
	assert.equal(
		overallStatus({ ...unknownChecks, focus: "warning" }),
		"warning",
	);
	assert.equal(
		overallStatus({ ...unknownChecks, focus: "poor", lighting: "warning" }),
		"poor",
	);
	assert.equal(overallStatus(classify()), "good");
});

test("EMA and three consecutive candidates; unknown motion resets immediately", () => {
	const filter = createQualityFilter();
	// First reading shows immediately; subsequent changes need three agreeing samples.
	const first = filter(balanced, null);
	assert.equal(first.focus, "good");
	assert.equal(first.stability, "unknown");
	assert.equal(filter(balanced, 0).focus, "good");
	const third = filter(balanced, 0);
	assert.equal(third.focus, "good");
	// Stability publishes as soon as one good motion reading exists.
	assert.equal(third.stability, "good");
	assert.equal(filter(balanced, null).stability, "unknown");
	assert.equal(filter({ ...balanced, laplacianVariance: 0 }, 0).focus, "good");
	let result;
	for (let i = 0; i < 12; i++)
		result = filter({ ...balanced, laplacianVariance: 0 }, 0);
	assert.equal(result.focus, "poor");
	assert.equal(createQualityFilter()(balanced, null).focus, "good");
});

test("initial warning/poor oscillation never strands valid samples in loading", () => {
	const filter = createQualityFilter(NATIVE_FOCUS_THRESHOLDS);
	assert.equal(
		filter({ ...balanced, laplacianVariance: 24 }, null).focus,
		"poor",
	);
	for (let i = 0; i < 40; i++) {
		const result = filter(
			{ ...balanced, laplacianVariance: i % 2 ? 0 : 600 },
			0,
		);
		assert.notEqual(result.focus, "unknown");
		assert.notEqual(result.lighting, "unknown");
		assert.notEqual(result.stability, "unknown");
	}
});

const fixture = (t, nativeFrames = true) => {
	const originals = new Map();
	const replace = (key, value) => {
		originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
		Object.defineProperty(globalThis, key, {
			configurable: true,
			writable: true,
			value,
		});
	};
	const document = new EventTarget();
	document.hidden = false;
	const window = new EventTarget();
	let draws = 0;
	let failed = false;
	let now = 1000;
	let nextId = 0;
	const frames = new Map();
	const timers = new Map();
	let pixels = new Uint8ClampedArray(4 * 4 * 4).fill(120);
	document.createElement = () => ({
		width: 300,
		height: 150,
		getContext: () => ({
			drawImage: () => {
				draws++;
			},
			getImageData: () => {
				if (failed) throw new Error("readback failed");
				return { data: pixels };
			},
		}),
	});
	class Stream {
		track = Object.assign(new EventTarget(), {
			id: "camera-one",
			muted: false,
			readyState: "live",
			stop: () => assert.fail("quality must not stop tracks"),
		});
		getVideoTracks = () => [this.track];
	}
	replace("document", document);
	replace("window", window);
	replace("MediaStream", Stream);
	replace("performance", { now: () => now });
	replace("setTimeout", (callback, delay) => {
		const id = ++nextId;
		timers.set(id, { callback, due: now + delay });
		return id;
	});
	replace("clearTimeout", (id) => timers.delete(id));
	const video = new EventTarget();
	Object.assign(video, {
		readyState: 2,
		paused: false,
		ended: false,
		videoWidth: 4,
		videoHeight: 4,
		currentTime: 0,
		srcObject: new Stream(),
	});
	if (nativeFrames)
		Object.assign(video, {
			requestVideoFrameCallback: (callback) => {
				const id = ++nextId;
				frames.set(id, callback);
				return id;
			},
			cancelVideoFrameCallback: (id) => frames.delete(id),
		});
	const updates = [];
	const stop = startLiveQuality(video, (quality) => updates.push(quality));
	t.after(() => {
		stop();
		for (const [key, descriptor] of originals) {
			if (descriptor) Object.defineProperty(globalThis, key, descriptor);
			else delete globalThis[key];
		}
	});
	const frame = (delay = 200, advanceMediaTime = true) => {
		now += delay;
		if (advanceMediaTime) video.currentTime += delay / 1000;
		for (const [id, callback] of [...frames]) {
			frames.delete(id);
			callback(now, {});
		}
		if (!nativeFrames)
			for (const [id, timer] of [...timers]) {
				if (timer.due <= now) {
					timers.delete(id);
					timer.callback();
				}
			}
	};
	return {
		video,
		document,
		window,
		frames,
		timers,
		updates,
		frame,
		stop,
		draws: () => draws,
		setPixels: (value) => {
			pixels = value;
		},
		latest: () => updates.at(-1),
		fail: (value) => {
			failed = value;
		},
		poll: (delay) => {
			now += delay;
			for (const [id, timer] of [...timers]) {
				if (timer.due <= now) {
					timers.delete(id);
					timer.callback();
				}
			}
		},
	};
};

test("sampler waits for intrinsic current data and throttles native frames", (t) => {
	const f = fixture(t);
	f.video.readyState = 1;
	f.frame();
	assert.equal(f.draws(), 0);
	f.video.readyState = 2;
	f.video.videoWidth = 0;
	f.frame();
	assert.equal(f.draws(), 0);
	f.video.videoWidth = 4;
	f.frame();
	assert.equal(f.latest().stability, "unknown");
	f.frame(30);
	// Two passes per sample: full frame for exposure/motion, native crop for focus.
	assert.equal(f.draws(), 2);
	f.frame(170);
	f.frame();
	f.frame();
	assert.equal(f.latest().stability, "good");
	assert.deepEqual(f.latest().preview, { width: 4, height: 4 });
	const count = f.updates.length;
	f.frame();
	assert.equal(
		f.updates.length,
		count,
		"unchanged statuses do not rerender React",
	);
});

test("live-frame callbacks settle quality when Android media time stays constant", (t) => {
	const f = fixture(t);
	for (let index = 0; index < 4; index++) f.frame(200, false);

	assert.equal(f.latest().unavailable, false);
	assert.equal(f.latest().stability, "good");
});

test("slow mobile frames settle instead of resetting into loading", (t) => {
	const f = fixture(t);
	for (let i = 0; i < 5; i++) {
		f.frame(650);
		f.poll(0);
	}
	assert.equal(f.latest().focus, "poor");
	assert.equal(f.latest().lighting, "good");
	assert.equal(f.latest().stability, "good");
	assert.equal(f.latest().unavailable, false);
});

test("sampler stability recovers from movement despite ongoing exposure changes", (t) => {
	const f = fixture(t);
	const width = 16;
	f.video.videoWidth = width;
	f.video.videoHeight = width;
	const pixels = (shift, exposure) => {
		const rgba = new Uint8ClampedArray(width * width * 4);
		for (let y = 0; y < width; y++) {
			for (let x = 0; x < width; x++) {
				const value =
					((x + shift) % width < 8 ? 80 : 160) + exposure + (x % 2 ? 6 : -6);
				const offset = (y * width + x) * 4;
				rgba.set([value, value, value, 255], offset);
			}
		}
		return rgba;
	};
	f.setPixels(pixels(0, 0));
	f.frame();
	f.setPixels(pixels(8, 0));
	f.frame();
	assert.equal(f.latest().stability, "poor");
	for (let i = 0; i < 16; i++) {
		f.setPixels(pixels(8, i % 2 ? 18 : 0));
		f.frame(1_000);
	}
	assert.equal(f.latest().stability, "good");
	assert.equal(f.latest().unavailable, false);
});

test("source resets keep object-photo focus thresholds", (t) => {
	const f = fixture(t);
	const pixels = new Uint8ClampedArray(4 * 4 * 4);
	for (let y = 0; y < 4; y++) {
		for (let x = 0; x < 4; x++) {
			const offset = (y * 4 + x) * 4;
			const value = x < 2 ? 100 : 125;
			pixels[offset] = value;
			pixels[offset + 1] = value;
			pixels[offset + 2] = value;
			pixels[offset + 3] = 255;
		}
	}
	f.setPixels(pixels);
	for (let index = 0; index < 4; index++) f.frame();

	assert.equal(f.latest().focus, "good");
});

test("stream, dimensions, orientation and long gaps reset temporal history", (t) => {
	const f = fixture(t);
	for (let i = 0; i < 4; i++) f.frame();
	assert.equal(f.latest().stability, "good");
	f.video.srcObject = new MediaStream();
	f.frame();
	assert.equal(f.latest().stability, "unknown");
	for (let i = 0; i < 3; i++) f.frame();
	f.video.videoWidth = 2;
	f.video.videoHeight = 8;
	f.frame();
	assert.equal(f.latest().stability, "unknown");
	assert.deepEqual(f.latest().preview, { width: 2, height: 8 });
	for (let i = 0; i < 3; i++) f.frame();
	f.window.dispatchEvent(new Event("orientationchange"));
	assert.equal(f.latest().overall, "unknown");
	for (let i = 0; i < 4; i++) f.frame();
	f.frame(1_600);
	assert.equal(f.latest().stability, "unknown");
});

test("hidden document suspends, resume warms up, stalled preview loses stale quality", (t) => {
	const f = fixture(t);
	for (let i = 0; i < 4; i++) f.frame();
	f.document.hidden = true;
	f.document.dispatchEvent(new Event("visibilitychange"));
	assert.equal(f.frames.size, 0);
	assert.equal(f.timers.size, 0);
	assert.equal(f.latest().overall, "unknown");
	f.document.hidden = false;
	f.document.dispatchEvent(new Event("visibilitychange"));
	f.frame();
	assert.equal(f.latest().stability, "unknown");
	f.poll(2_200);
	assert.equal(f.latest().unavailable, true);
	f.frame();
	assert.equal(f.latest().unavailable, false);
	assert.equal(f.latest().stability, "unknown");
});

test("readback failure leaves capture stream alone, recovery warms up", (t) => {
	const f = fixture(t);
	for (let i = 0; i < 4; i++) f.frame();
	f.fail(true);
	f.frame();
	assert.equal(f.latest().unavailable, true);
	assert.equal(f.latest().focus, "unknown");
	f.fail(false);
	f.frame();
	assert.equal(f.latest().unavailable, false);
	assert.equal(f.latest().stability, "unknown");
});

test("timer fallback works, interruption clears status, cleanup tolerates Strict Mode remount", (t) => {
	const f = fixture(t, false);
	for (let i = 0; i < 4; i++) f.frame();
	assert.equal(f.latest().stability, "good");
	f.video.dispatchEvent(new Event("pause"));
	assert.equal(f.latest().overall, "unknown");
	f.stop();
	assert.equal(f.timers.size, 0);
	const stopAgain = startLiveQuality(f.video, () => {});
	assert.equal(f.timers.size, 1);
	stopAgain();
	assert.equal(f.timers.size, 0);
	assert.equal(f.frames.size, 0);
});

test("camera that never produces its first frame becomes unavailable, then recovers", (t) => {
	const f = fixture(t);
	f.video.readyState = 1;
	f.poll(2_200);
	assert.equal(f.latest().unavailable, true);
	f.video.readyState = 2;
	f.frame();
	assert.equal(f.latest().unavailable, false);
});

test("timer fallback recovers when native frame callbacks stop", (t) => {
	const f = fixture(t);
	f.frames.clear();
	for (let i = 0; i < 4; i++) {
		f.video.currentTime += 0.2;
		f.poll(200);
	}
	assert.equal(f.latest().stability, "good");
	assert.ok(f.draws() >= 3);
});

test("timer fallback never recovers from a frozen frame until media time advances", (t) => {
	const f = fixture(t, false);
	for (let i = 0; i < 4; i++) f.frame();
	const draws = f.draws();
	f.poll(2_200);
	assert.equal(f.latest().unavailable, true);
	f.poll(600);
	assert.equal(f.latest().unavailable, true);
	assert.equal(f.draws(), draws);
	f.frame();
	assert.equal(f.latest().unavailable, false);
	assert.equal(f.latest().stability, "unknown");
});

test("native callback and watchdog cancelled on capture/unmount", (t) => {
	const f = fixture(t);
	assert.equal(f.frames.size, 1);
	assert.equal(f.timers.size, 1);
	f.stop();
	assert.equal(f.frames.size, 0);
	assert.equal(f.timers.size, 0);
	f.frame();
	assert.equal(f.draws(), 0);
});
