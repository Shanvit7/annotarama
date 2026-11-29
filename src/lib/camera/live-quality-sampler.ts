import {
	analysisSize,
	analyzeGray,
	combineCapturedMetrics,
	createQualityFilter,
	type LiveQuality,
	NATIVE_FOCUS_THRESHOLDS,
	nativeCropRect,
	overallStatus,
	type PixelMetrics,
	rgbaToGray,
	sceneMotion,
	unknownQuality,
} from "@/lib/camera/quality";

// Observes the existing preview; never owns or stops its MediaStream tracks.
export const startLiveQuality = (
	video: HTMLVideoElement,
	onQuality: (quality: LiveQuality) => void,
) => {
	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d", { willReadFrequently: true });
	const cropCanvas = document.createElement("canvas");
	const cropContext = cropCanvas.getContext("2d", { willReadFrequently: true });
	let current: Uint8Array = new Uint8Array(0);
	let previous: Uint8Array = new Uint8Array(0);
	let cropGray = new Uint8Array(0);
	// Same native-pixel thresholds as the saved photo, so "good" in the preview
	// means the still will pass the same sharpness test.
	let filter = createQualityFilter(NATIVE_FOCUS_THRESHOLDS);
	let lastSample = 0;
	let samplingSince = performance.now();
	let lastMediaTime = -1;
	let hasPrevious = false;
	let source: HTMLVideoElement["srcObject"] = null;
	let trackId: string | undefined;
	let width = 0;
	let height = 0;
	let frameId: number | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let stopped = false;
	let published = unknownQuality;
	let generation = 0;
	let busy = false;
	let jobStarted = 0;
	let sampleInterval = 200;
	let useWorker =
		typeof Worker !== "undefined" &&
		typeof OffscreenCanvas !== "undefined" &&
		typeof createImageBitmap === "function";

	const publish = (next: LiveQuality) => {
		if (
			next.focus === published.focus &&
			next.lighting === published.lighting &&
			next.stability === published.stability &&
			next.lightingDirection === published.lightingDirection &&
			next.unavailable === published.unavailable &&
			next.preview?.width === published.preview?.width &&
			next.preview?.height === published.preview?.height
		)
			return;
		published = next;
		onQuality(next);
	};
	const reset = (unavailable = false) => {
		generation++;
		filter = createQualityFilter(NATIVE_FOCUS_THRESHOLDS);
		hasPrevious = false;
		lastSample = 0;
		publish({ ...unknownQuality, unavailable });
	};
	const cancel = () => {
		if (frameId !== null) video.cancelVideoFrameCallback(frameId);
		if (timer !== null) clearTimeout(timer);
		frameId = null;
		timer = null;
	};
	const complete = (
		metrics: PixelMetrics,
		gray: Uint8Array,
		now: number,
		gap: number,
	) => {
		const motion =
			hasPrevious && gap <= 1_500
				? sceneMotion(gray, previous, analysisSize(width, height).width, gap)
				: null;
		const checks = filter(metrics, motion);
		publish({
			...checks,
			overall: overallStatus(checks),
			preview: { width, height },
			unavailable: false,
		});
		previous = gray;
		hasPrevious = true;
		lastSample = now;
	};
	const sample = (now: number, freshVideoFrame = false) => {
		if (busy || (lastSample && now - lastSample < sampleInterval)) return;
		const stream = video.srcObject;
		const track =
			stream instanceof MediaStream ? stream.getVideoTracks()[0] : undefined;
		if (
			video.readyState < 2 ||
			video.paused ||
			video.ended ||
			!video.videoWidth ||
			!video.videoHeight ||
			track?.muted ||
			track?.readyState === "ended"
		) {
			reset(published.unavailable);
			return;
		}
		if (
			stream !== source ||
			track?.id !== trackId ||
			width !== video.videoWidth ||
			height !== video.videoHeight
		) {
			reset();
			samplingSince = now;
			lastMediaTime = -1;
			source = stream;
			trackId = track?.id;
			width = video.videoWidth;
			height = video.videoHeight;
		}
		if (!freshVideoFrame && video.currentTime === lastMediaTime) return;
		const gap = now - lastSample;
		if (useWorker) {
			busy = true;
			jobStarted = now;
			const version = generation;
			lastMediaTime = video.currentTime;
			lastSample = now;
			void import("@/lib/worker/photo-quality")
				.then(({ analyzeLiveFrameInWorker }) => analyzeLiveFrameInWorker(video))
				.then(({ metrics, gray }) => {
					if (stopped || version !== generation) return;
					if (
						video.srcObject !== source ||
						video.videoWidth !== width ||
						video.videoHeight !== height
					) {
						reset();
						return;
					}
					complete(metrics, gray, now, gap);
				})
				.catch(() => {
					if (stopped || version !== generation) return;
					// Older mobile browsers may expose Worker but lack its canvas API.
					useWorker = false;
					reset(true);
				})
				.finally(() => {
					busy = false;
					// Back pressure: slow devices sample less, never queue camera frames.
					sampleInterval = Math.min(
						1_000,
						Math.max(200, (performance.now() - now) * 2),
					);
				});
			return;
		}
		try {
			if (!context) throw new Error("Canvas unavailable");
			const size = analysisSize(width, height);
			if (
				canvas.width !== size.width ||
				canvas.height !== size.height ||
				current.length !== size.width * size.height
			) {
				canvas.width = size.width;
				canvas.height = size.height;
				current = new Uint8Array(size.width * size.height);
				previous = new Uint8Array(current.length);
			}
			context.drawImage(video, 0, 0, size.width, size.height);
			rgbaToGray(
				context.getImageData(0, 0, size.width, size.height).data,
				current,
			);
			const frameMetrics = analyzeGray(current, size.width, size.height);
			if (!frameMetrics) throw new Error("Invalid frame dimensions");

			// Sharpness needs native sensor pixels: a 320px preview frame stays high
			// contrast even when the saved still is soft, which made the live focus
			// verdict optimistic.
			if (!cropContext) throw new Error("Canvas unavailable");
			const crop = nativeCropRect(width, height);
			if (
				cropCanvas.width !== crop.width ||
				cropCanvas.height !== crop.height ||
				cropGray.length !== crop.width * crop.height
			) {
				cropCanvas.width = crop.width;
				cropCanvas.height = crop.height;
				cropGray = new Uint8Array(crop.width * crop.height);
			}
			cropContext.drawImage(
				video,
				crop.sx,
				crop.sy,
				crop.width,
				crop.height,
				0,
				0,
				crop.width,
				crop.height,
			);
			rgbaToGray(
				cropContext.getImageData(0, 0, crop.width, crop.height).data,
				cropGray,
			);
			const cropMetrics = analyzeGray(cropGray, crop.width, crop.height);
			if (!cropMetrics) throw new Error("Invalid crop dimensions");

			const reusable = previous;
			complete(
				combineCapturedMetrics(cropMetrics, frameMetrics),
				current,
				now,
				gap,
			);
			current = reusable;
			sampleInterval = Math.min(
				1_000,
				Math.max(200, (performance.now() - now) * 2),
			);
			lastMediaTime = video.currentTime;
		} catch {
			reset(true);
			// Throttle retries too; a readback error must never disable capture.
			lastSample = now;
		}
	};
	const tick: VideoFrameRequestCallback = (now) => {
		frameId = null;
		if (stopped || document.hidden) return;
		sample(now, true);
		frameId = video.requestVideoFrameCallback(tick);
	};
	const poll = () => {
		timer = null;
		if (stopped || document.hidden) return;
		const now = performance.now();
		if (busy && now - jobStarted > 2_000) {
			// Independent of resets: orientation/visibility must not hide a hung job.
			useWorker = false;
			busy = false;
			reset(true);
		} else if (lastSample && now - lastSample > 2_000) reset(true);
		else if (!lastSample && now - samplingSince > 2_000) reset(true);
		// Keep timer sampling as a fallback: mobile browsers can stop delivering
		// video-frame callbacks while the preview itself continues updating.
		sample(now);
		timer = setTimeout(poll, 200);
	};
	const resume = () => {
		cancel();
		samplingSince = performance.now();
		reset();
		if (stopped || document.hidden) return;
		if (typeof video.requestVideoFrameCallback === "function")
			frameId = video.requestVideoFrameCallback(tick);
		timer = setTimeout(poll, 200);
	};
	const interrupt = () => {
		samplingSince = performance.now();
		reset();
	};
	document.addEventListener("visibilitychange", resume);
	window.addEventListener("orientationchange", resume);
	for (const event of ["emptied", "waiting", "pause", "ended"])
		video.addEventListener(event, interrupt);
	resume();
	return () => {
		stopped = true;
		cancel();
		document.removeEventListener("visibilitychange", resume);
		window.removeEventListener("orientationchange", resume);
		for (const event of ["emptied", "waiting", "pause", "ended"])
			video.removeEventListener(event, interrupt);
	};
};
