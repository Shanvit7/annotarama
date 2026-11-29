import type {
	PixelMetrics,
	unknownCapturedPhotoQuality,
} from "@/lib/camera/quality";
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

// Transfer the camera frame, not its pixels: canvas readback and both analysis
// passes stay off the UI thread. The sampler permits only one job at a time.
export const analyzeLiveFrameInWorker = async (
	video: HTMLVideoElement,
): Promise<{ metrics: PixelMetrics; gray: Uint8Array }> => {
	const bitmap = await createImageBitmap(video);
	try {
		return await runInWorker(
			PhotoQualityWorker,
			{ live: true, bitmap },
			[bitmap],
			2_000,
		);
	} finally {
		bitmap.close();
	}
};
