import {
	analysisSize,
	analyzeGray,
	classifyQuality,
	rgbaToGray,
	unknownCapturedPhotoQuality,
} from "@/lib/image-quality";

type PhotoQualityRequest = {
	id: number;
	photo: Blob;
	bitmap: ImageBitmap | null;
};

self.onmessage = async ({ data }: MessageEvent<PhotoQualityRequest>) => {
	let bitmap = data.bitmap;
	try {
		bitmap ??= await createImageBitmap(data.photo, {
			imageOrientation: "from-image",
		});
		const size = analysisSize(bitmap.width, bitmap.height);
		const canvas = new OffscreenCanvas(size.width, size.height);
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context) {
			self.postMessage({ id: data.id, result: unknownCapturedPhotoQuality });
			return;
		}
		context.drawImage(bitmap, 0, 0, size.width, size.height);
		const gray = new Uint8Array(size.width * size.height);
		rgbaToGray(context.getImageData(0, 0, size.width, size.height).data, gray);
		const metrics = analyzeGray(gray, size.width, size.height);
		const result = metrics
			? classifyQuality(metrics, null)
			: unknownCapturedPhotoQuality;
		self.postMessage({ id: data.id, result });
	} catch (error) {
		self.postMessage({
			id: data.id,
			error: error instanceof Error ? error.message : String(error),
		});
	} finally {
		bitmap?.close();
	}
};
