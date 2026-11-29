import {
	analysisSize,
	analyzeGray,
	classifyQuality,
	combineCapturedMetrics,
	NATIVE_FOCUS_THRESHOLDS,
	nativeCropRect,
	QUALITY_STATUS,
	rgbaToGray,
} from "@/lib/camera/quality";

type PhotoQualityRequest = { id: number } & (
	| { live: true; bitmap: ImageBitmap }
	| { live?: false; photo: Blob; bitmap: ImageBitmap | null }
);

self.onmessage = async ({ data }: MessageEvent<PhotoQualityRequest>) => {
	let bitmap = data.bitmap;
	try {
		if (!bitmap && !data.live)
			bitmap = await createImageBitmap(data.photo, {
				imageOrientation: "from-image",
			});
		if (!bitmap) throw new Error("Image unavailable");
		// Pass 1: native 1:1 pixels for sharpness — a downsample erases the
		// softness being measured.
		const crop = nativeCropRect(bitmap.width, bitmap.height);
		const focusCanvas = new OffscreenCanvas(crop.width, crop.height);
		const focusContext = focusCanvas.getContext("2d", {
			willReadFrequently: true,
		});
		if (!focusContext) throw new Error("Image analysis unavailable");
		focusContext.drawImage(
			bitmap,
			crop.sx,
			crop.sy,
			crop.width,
			crop.height,
			0,
			0,
			crop.width,
			crop.height,
		);
		const focusGray = new Uint8Array(crop.width * crop.height);
		rgbaToGray(
			focusContext.getImageData(0, 0, crop.width, crop.height).data,
			focusGray,
		);
		const focusSample = analyzeGray(focusGray, crop.width, crop.height);

		// Pass 2: whole frame for exposure — one dark corner or a bright window
		// must not decide the lighting verdict.
		const size = analysisSize(bitmap.width, bitmap.height);
		const lightingCanvas = new OffscreenCanvas(size.width, size.height);
		const lightingContext = lightingCanvas.getContext("2d", {
			willReadFrequently: true,
		});
		if (!lightingContext) throw new Error("Image analysis unavailable");
		lightingContext.drawImage(bitmap, 0, 0, size.width, size.height);
		const lightingGray = new Uint8Array(size.width * size.height);
		rgbaToGray(
			lightingContext.getImageData(0, 0, size.width, size.height).data,
			lightingGray,
		);
		const lightingSample = analyzeGray(lightingGray, size.width, size.height);

		if (!focusSample || !lightingSample)
			throw new Error("Image analysis unavailable");
		const metrics = combineCapturedMetrics(focusSample, lightingSample);
		if (data.live) {
			self.postMessage(
				{ id: data.id, result: { metrics, gray: lightingGray } },
				{ transfer: [lightingGray.buffer] },
			);
			return;
		}
		const result = classifyQuality(metrics, null, NATIVE_FOCUS_THRESHOLDS);
		self.postMessage({
			id: data.id,
			result: { ...result, stability: QUALITY_STATUS.unknown },
		});
	} catch (error) {
		self.postMessage({
			id: data.id,
			error: error instanceof Error ? error.message : String(error),
		});
	} finally {
		bitmap?.close();
	}
};
