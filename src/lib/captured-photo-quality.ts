import {
	analysisSize,
	analyzeGray,
	classifyQuality,
	rgbaToGray,
	unknownCapturedPhotoQuality,
} from "@/lib/image-quality";
import { logger } from "@/lib/logger";

const assessOnMainThread = async (
	photo: Blob,
	bitmap: ImageBitmap | null = null,
): Promise<typeof unknownCapturedPhotoQuality> => {
	try {
		bitmap ??= await createImageBitmap(photo, {
			imageOrientation: "from-image",
		});
		const size = analysisSize(bitmap.width, bitmap.height);
		const canvas = document.createElement("canvas");
		canvas.width = size.width;
		canvas.height = size.height;
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context) return unknownCapturedPhotoQuality;
		context.drawImage(bitmap, 0, 0, size.width, size.height);
		const gray = new Uint8Array(size.width * size.height);
		rgbaToGray(context.getImageData(0, 0, size.width, size.height).data, gray);
		const metrics = analyzeGray(gray, size.width, size.height);
		if (!metrics) return unknownCapturedPhotoQuality;
		const { focus, lighting, lightingDirection } = classifyQuality(
			metrics,
			null,
		);
		return { focus, lighting, lightingDirection };
	} catch {
		return unknownCapturedPhotoQuality;
	} finally {
		bitmap?.close();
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
