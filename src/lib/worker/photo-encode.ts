import { logger } from "@/lib/logger";
import { runInWorker } from "@/lib/worker/host";

const encodeOnMainThread = (canvas: HTMLCanvasElement, quality: number) =>
	new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(result) =>
				result ? resolve(result) : reject(new Error("Photo encoding failed")),
			"image/jpeg",
			quality,
		);
	});

// Encodes a canvas to a JPEG blob off the main thread, falling back to
// `toBlob` when the browser cannot run the worker path.
export const encodePhoto = async (
	canvas: HTMLCanvasElement,
	quality: number,
): Promise<Blob> => {
	if (typeof OffscreenCanvas === "undefined") {
		return await encodeOnMainThread(canvas, quality);
	}
	try {
		const bitmap = await createImageBitmap(canvas);
		// Loaded lazily so Node-based tests never resolve a `?worker` specifier.
		const { default: PhotoEncodeWorker } = await import(
			"@/lib/worker/photo-encode.worker.ts?worker"
		);
		return await runInWorker<Blob>(PhotoEncodeWorker, { bitmap, quality }, [
			bitmap,
		]);
	} catch (workerError) {
		logger.warn("Worker encoding unavailable", workerError);
		return await encodeOnMainThread(canvas, quality);
	}
};
