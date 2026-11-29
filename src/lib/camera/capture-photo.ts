import { CAMERA_ERROR_CODE } from "@/lib/camera/camera-errors";
import type {
	CameraError,
	CameraResolution,
	CapturedPhoto,
	NativePhotoCapture,
} from "@/lib/camera/camera-types";
import { APP_IS_DEVELOPMENT } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { encodePhoto } from "@/lib/worker";

type PhotoResolutionCapabilities = {
	imageWidth?: { max?: number };
	imageHeight?: { max?: number };
};
type PhotoResolution = CameraResolution;

export const getMaxPhotoResolution = (
	capabilities: PhotoResolutionCapabilities | undefined,
): PhotoResolution | null => {
	const width = capabilities?.imageWidth?.max ?? 0;
	const height = capabilities?.imageHeight?.max ?? 0;
	return width > 0 && height > 0 ? { width, height } : null;
};

// Prefer the camera's own still-image pipeline: it bypasses the downscaled preview
// frames the browser hands to <video>, so photos keep native sensor resolution.
export const captureNativePhoto = async (
	track: MediaStreamTrack,
): Promise<NativePhotoCapture> => {
	const ImageCaptureCtor = (
		globalThis as typeof globalThis & {
			ImageCapture?: new (
				track: MediaStreamTrack,
			) => {
				takePhoto: (settings?: {
					imageWidth: number;
					imageHeight: number;
				}) => Promise<Blob>;
				getPhotoCapabilities?: () => Promise<PhotoResolutionCapabilities>;
			};
		}
	).ImageCapture;
	if (!ImageCaptureCtor) {
		return { photo: null, bitmap: null };
	}

	let nativeBlob: Blob;
	let bitmap: ImageBitmap;
	try {
		const imageCapture = new ImageCaptureCtor(track);
		let photoResolution: PhotoResolution | null = null;
		try {
			photoResolution = getMaxPhotoResolution(
				await imageCapture.getPhotoCapabilities?.(),
			);
		} catch (capabilitiesError) {
			logger.warn("Could not read maximum photo resolution", capabilitiesError);
		}

		if (photoResolution) {
			try {
				nativeBlob = await imageCapture.takePhoto({
					imageWidth: photoResolution.width,
					imageHeight: photoResolution.height,
				});
			} catch (settingsError) {
				logger.warn("Maximum photo settings unavailable", settingsError);
				nativeBlob = await imageCapture.takePhoto();
			}
		} else {
			nativeBlob = await imageCapture.takePhoto();
		}
		bitmap = await createImageBitmap(nativeBlob, {
			imageOrientation: "from-image",
		});
	} catch (nativeError) {
		// Not fatal: callers fall back to a canvas grab of the preview frame.
		logger.warn("Native photo capture unavailable", nativeError);
		return { photo: null, bitmap: null };
	}

	const { width, height } = bitmap;
	// Reuse decoded pixels for saved-photo quality assessment; close after analysis.
	return {
		photo: { blob: nativeBlob, width, height },
		bitmap,
	};
};

const JPEG_QUALITY = 0.92;

export const sampleMeanLuminance = (source: CanvasImageSource) => {
	const canvas = document.createElement("canvas");
	canvas.width = 32;
	canvas.height = 32;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	context.drawImage(source, 0, 0, canvas.width, canvas.height);
	const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
	let total = 0;
	for (let index = 0; index < data.length; index += 4) {
		total +=
			data[index] * 0.2126 +
			data[index + 1] * 0.7152 +
			data[index + 2] * 0.0722;
	}
	return Math.round(total / (data.length / 4));
};

// Shared 2D-context + JPEG encoding path. Returns a user-facing error instead of
// throwing so a browser that blocks canvas readback fails visibly, not silently.
export const encodeFrameToJpeg = async (
	draw: (context: CanvasRenderingContext2D) => void | Promise<void>,
	width: number,
	height: number,
): Promise<
	{ photo: CapturedPhoto; error: null } | { photo: null; error: CameraError }
> => {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;

	let context: CanvasRenderingContext2D | null = null;
	try {
		context = canvas.getContext("2d");
	} catch (contextError) {
		logger.error("Canvas 2D context unavailable", contextError);
	}
	if (!context) {
		return {
			photo: null,
			error: {
				code: CAMERA_ERROR_CODE.captureUnsupported,
				message:
					"This browser cannot save photos. Try Chrome, Edge, or Safari, or update this browser.",
			},
		};
	}

	try {
		await draw(context);
	} catch (drawError) {
		logger.error("Could not draw the camera frame", drawError);
		return {
			photo: null,
			error: {
				code: CAMERA_ERROR_CODE.captureFailed,
				message:
					"The photo could not be read from the camera. Check that other apps are not using it, then try again.",
			},
		};
	}

	try {
		const sourceLuminance = APP_IS_DEVELOPMENT
			? sampleMeanLuminance(canvas)
			: null;
		const blob = await encodePhoto(canvas, JPEG_QUALITY);
		if (APP_IS_DEVELOPMENT) {
			let jpegLuminance: number | null = null;
			try {
				const bitmap = await createImageBitmap(blob);
				jpegLuminance = sampleMeanLuminance(bitmap);
				bitmap.close();
			} catch (diagnosticError) {
				logger.debug("Could not inspect encoded camera JPEG", diagnosticError);
			}
			logger.debug("Camera capture luminance", {
				source: "video-canvas",
				width,
				height,
				bytes: blob.size,
				sourceLuminance,
				jpegLuminance,
			});
		}
		return { photo: { blob, width, height }, error: null };
	} catch (encodeError) {
		logger.error("Photo encoding failed", encodeError);
		return {
			photo: null,
			error: {
				code: CAMERA_ERROR_CODE.captureFailed,
				message:
					"The photo could not be saved. Free up some device memory, then try again.",
			},
		};
	}
};
