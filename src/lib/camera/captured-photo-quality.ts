import {
	analysisSize,
	analyzeGray,
	classifyQuality,
	combineCapturedMetrics,
	NATIVE_FOCUS_THRESHOLDS,
	nativeCropRect,
	QUALITY_STATUS,
	rgbaToGray,
	unknownCapturedPhotoQuality,
} from "@/lib/camera/quality";
import { logger } from "@/lib/logger";

const analyzeRegion = (
	draw: (
		context: CanvasRenderingContext2D,
		width: number,
		height: number,
	) => void,
	width: number,
	height: number,
) => {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	draw(context, width, height);
	const gray = new Uint8Array(width * height);
	rgbaToGray(context.getImageData(0, 0, width, height).data, gray);
	return analyzeGray(gray, width, height);
};

const assessOnMainThread = async (
	photo: Blob,
	bitmap: ImageBitmap | null = null,
): Promise<typeof unknownCapturedPhotoQuality> => {
	let image = bitmap;
	try {
		image ??= await createImageBitmap(photo, {
			imageOrientation: "from-image",
		});
		const source: ImageBitmap = image;
		const crop = nativeCropRect(source.width, source.height);
		const focusSample = analyzeRegion(
			(context, width, height) =>
				context.drawImage(
					source,
					crop.sx,
					crop.sy,
					width,
					height,
					0,
					0,
					width,
					height,
				),
			crop.width,
			crop.height,
		);
		const size = analysisSize(source.width, source.height);
		const lightingSample = analyzeRegion(
			(context, width, height) =>
				context.drawImage(source, 0, 0, width, height),
			size.width,
			size.height,
		);
		if (!focusSample || !lightingSample) return unknownCapturedPhotoQuality;
		const { focus, lighting, lightingDirection } = classifyQuality(
			combineCapturedMetrics(focusSample, lightingSample),
			null,
			NATIVE_FOCUS_THRESHOLDS,
		);
		// A still has no motion of its own; the caller fills in the preview
		// stability captured at the shutter.
		return {
			focus,
			lighting,
			lightingDirection,
			stability: QUALITY_STATUS.unknown,
		};
	} catch {
		return unknownCapturedPhotoQuality;
	} finally {
		image?.close();
	}
};

export const assessCapturedPhoto = async (
	photo: Blob,
	bitmap: ImageBitmap | null = null,
): Promise<typeof unknownCapturedPhotoQuality> => {
	if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined")
		return await assessOnMainThread(photo, bitmap);

	try {
		const { assessPhotoInWorker } = await import("@/lib/worker/photo-quality");
		return await assessPhotoInWorker(photo, bitmap);
	} catch (workerError) {
		logger.warn("Saved-photo analysis worker unavailable", workerError);
		bitmap?.close();
		return await assessOnMainThread(photo);
	}
};
