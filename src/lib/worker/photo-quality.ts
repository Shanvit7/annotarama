import type { unknownCapturedPhotoQuality } from "@/lib/image-quality";
import { runInWorker } from "@/lib/worker/host";
import PhotoQualityWorker from "./photo-quality.worker.ts?worker";

export const assessPhotoInWorker = async (
	photo: Blob,
	bitmap: ImageBitmap | null,
): Promise<typeof unknownCapturedPhotoQuality> =>
	await runInWorker(
		PhotoQualityWorker,
		{ photo, bitmap },
		bitmap ? [bitmap] : [],
	);
