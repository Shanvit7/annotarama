import type { unknownCapturedPhotoQuality } from "@/lib/camera/quality";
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
