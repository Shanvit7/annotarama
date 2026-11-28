import {
	analysisSize,
	analyzeGray,
	classifyQuality,
	rgbaToGray,
	unknownCapturedPhotoQuality,
} from "@/lib/image-quality";

export const assessCapturedPhoto = async (
	photo: Blob,
): Promise<typeof unknownCapturedPhotoQuality> => {
	let bitmap: ImageBitmap | null = null;
	try {
		bitmap = await createImageBitmap(photo, {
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
