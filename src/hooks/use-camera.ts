import { useCallback, useEffect, useRef, useState } from "react";
import { APP_IS_DEVELOPMENT } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { encodePhoto } from "@/lib/worker";

export const CAMERA_STATUS = {
	idle: "idle",
	requesting: "requesting",
	live: "live",
	capturing: "capturing",
	captured: "captured",
	error: "error",
} as const;
export type CameraStatus = (typeof CAMERA_STATUS)[keyof typeof CAMERA_STATUS];

const CAMERA_ERROR_CODE = {
	unsupported: "unsupported",
	permissionDenied: "permission-denied",
	cameraNotFound: "camera-not-found",
	cameraInUse: "camera-in-use",
	constraintsUnsupported: "constraints-unsupported",
	previewFailed: "preview-failed",
	captureNotReady: "capture-not-ready",
	captureUnsupported: "capture-unsupported",
	captureFailed: "capture-failed",
	torchUnsupported: "torch-unsupported",
	torchFailed: "torch-failed",
	unknown: "unknown",
} as const;
type CameraErrorCode =
	(typeof CAMERA_ERROR_CODE)[keyof typeof CAMERA_ERROR_CODE];

export type CameraError = {
	code: CameraErrorCode;
	message: string;
};

export type CapturedPhoto = {
	blob: Blob;
	width: number;
	height: number;
};

export type CameraResolution = { width: number; height: number };
type TorchCapabilities = { torch?: boolean };
type TorchConstraints = MediaTrackConstraints & {
	advanced?: Array<MediaTrackConstraintSet & { torch?: boolean }>;
};
type CameraTrackConstraints = MediaTrackConstraints & {
	resizeMode?: ConstrainDOMString;
};
type PhotoResolutionCapabilities = {
	imageWidth?: { max?: number };
	imageHeight?: { max?: number };
};
type PhotoResolution = CameraResolution;
type NativePhotoCapture = {
	photo: CapturedPhoto | null;
	bitmap: ImageBitmap | null;
};
type CapturedPhotoForAnalysis = CapturedPhoto & {
	analysisBitmap?: ImageBitmap;
};

const stopTracks = (stream: MediaStream) => {
	stream.getTracks().forEach((track) => {
		track.stop();
	});
};

export const getMaxPhotoResolution = (
	capabilities: PhotoResolutionCapabilities | undefined,
): PhotoResolution | null => {
	const width = capabilities?.imageWidth?.max ?? 0;
	const height = capabilities?.imageHeight?.max ?? 0;
	return width > 0 && height > 0 ? { width, height } : null;
};

// `imageWidth` and `imageHeight` are independent ranges, so the combined maximum
// is often rejected. Try the biggest plausible shapes first and keep the first
// accepted one; the caller still falls back to the browser default afterwards.
export const photoResolutionCandidates = (
	capabilities: PhotoResolutionCapabilities | undefined,
): PhotoResolution[] => {
	const maxWidth = Math.floor(capabilities?.imageWidth?.max ?? 0);
	const maxHeight = Math.floor(capabilities?.imageHeight?.max ?? 0);
	if (maxWidth <= 0 || maxHeight <= 0) return [];
	const candidate = (width: number, height: number): PhotoResolution => ({
		width,
		height: Math.min(Math.round(height), maxHeight),
	});
	const candidates = [
		candidate(maxWidth, maxHeight),
		candidate(maxWidth, (maxWidth * 3) / 4),
		candidate(maxWidth, (maxWidth * 9) / 16),
		candidate(maxWidth / 2, maxHeight / 2),
	];
	const seen = new Set<string>();
	return candidates.filter(({ width, height }) => {
		if (width <= 0 || height <= 0) return false;
		const key = `${width}x${height}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

// Prefer the camera's own still-image pipeline: it bypasses the downscaled preview
// frames the browser hands to <video>, so photos keep native sensor resolution.
const captureNativePhoto = async (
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
		let candidates: PhotoResolution[] = [];
		try {
			candidates = photoResolutionCandidates(
				await imageCapture.getPhotoCapabilities?.(),
			);
		} catch (capabilitiesError) {
			logger.warn("Could not read maximum photo resolution", capabilitiesError);
		}

		let captured: Blob | null = null;
		for (const settings of candidates) {
			try {
				captured = await imageCapture.takePhoto({
					imageWidth: settings.width,
					imageHeight: settings.height,
				});
				break;
			} catch (settingsError) {
				logger.warn("Photo settings unavailable", {
					...settings,
					error: settingsError,
				});
			}
		}
		nativeBlob = captured ?? (await imageCapture.takePhoto());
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

const sampleMeanLuminance = (source: CanvasImageSource) => {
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
const encodeFrameToJpeg = async (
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

export const mapCameraError = (error: unknown): CameraError => {
	const name = error instanceof Error ? error.name : "";

	switch (name) {
		case "NotAllowedError":
		case "SecurityError":
			return {
				code: CAMERA_ERROR_CODE.permissionDenied,
				message:
					"Allow camera access in your browser settings, then try again.",
			};
		case "NotFoundError":
			return {
				code: CAMERA_ERROR_CODE.cameraNotFound,
				message: "No camera was found. Connect a camera and try again.",
			};
		case "NotReadableError":
			return {
				code: CAMERA_ERROR_CODE.cameraInUse,
				message:
					"The camera is unavailable. Close other apps using it, then try again.",
			};
		case "OverconstrainedError":
			return {
				code: CAMERA_ERROR_CODE.constraintsUnsupported,
				message: "This camera cannot use the requested settings. Try again.",
			};
		default:
			return {
				code: CAMERA_ERROR_CODE.unknown,
				message:
					"Camera could not be started. Check your browser settings and try again.",
			};
	}
};

const createCameraError = (
	code: CameraErrorCode,
	message: string,
): CameraError => ({
	code,
	message,
});

export const useCamera = () => {
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const trackEndedRef = useRef<MediaStreamTrack | null>(null);
	const photoRef = useRef<CapturedPhoto | null>(null);
	const requestIdRef = useRef(0);
	const torchRequestRef = useRef(0);
	const [status, setStatus] = useState<CameraStatus>(CAMERA_STATUS.idle);
	const [error, setError] = useState<CameraError | null>(null);
	const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
	const [torchSupported, setTorchSupported] = useState(false);
	const [torchEnabled, setTorchEnabled] = useState(false);
	const [torchPending, setTorchPending] = useState(false);
	const [resolution, setResolution] = useState<CameraResolution | null>(null);
	const [cameraIds, setCameraIds] = useState<string[]>([]);
	const [activeCameraIndex, setActiveCameraIndex] = useState(0);
	const selectedCameraIdRef = useRef<string | null>(null);

	const releaseStream = useCallback(() => {
		torchRequestRef.current += 1;
		setTorchPending(false);
		if (trackEndedRef.current) trackEndedRef.current.onended = null;
		trackEndedRef.current = null;
		const stream = streamRef.current;
		streamRef.current = null;
		if (stream) stopTracks(stream);

		if (videoRef.current?.srcObject === stream) {
			videoRef.current.srcObject = null;
		}
	}, []);

	const stopCamera = useCallback(() => {
		requestIdRef.current += 1;
		releaseStream();
		setTorchSupported(false);
		setTorchEnabled(false);
		setResolution(null);
		setError(null);
		setStatus(photoRef.current ? CAMERA_STATUS.captured : CAMERA_STATUS.idle);
	}, [releaseStream]);

	const startCamera = useCallback(
		async (deviceId?: string) => {
			requestIdRef.current += 1;
			const requestId = requestIdRef.current;
			releaseStream();
			photoRef.current = null;
			setPhoto(null);
			setTorchSupported(false);
			setTorchEnabled(false);
			setResolution(null);
			setError(null);
			setStatus(CAMERA_STATUS.requesting);

			if (
				typeof navigator === "undefined" ||
				!navigator.mediaDevices?.getUserMedia
			) {
				setError(
					createCameraError(
						"unsupported",
						"Camera access is unavailable here. Use a supported browser on HTTPS or localhost.",
					),
				);
				setStatus(CAMERA_STATUS.error);
				return;
			}

			let stream: MediaStream;
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					audio: false,
					video: {
						...(deviceId
							? { deviceId: { exact: deviceId } }
							: { facingMode: { ideal: "environment" } }),
						width: { ideal: 3840 },
						height: { ideal: 2160 },
						resizeMode: { ideal: "none" },
					} as CameraTrackConstraints,
				});
			} catch (cameraError) {
				if (requestId !== requestIdRef.current) return;
				logger.warn("Camera access failed", cameraError);
				setError(mapCameraError(cameraError));
				setStatus(CAMERA_STATUS.error);
				return;
			}

			if (requestId !== requestIdRef.current) {
				stopTracks(stream);
				return;
			}

			const video = videoRef.current;
			const track = stream.getVideoTracks()[0];
			if (!video || !track) {
				stopTracks(stream);
				setError(
					createCameraError(
						"preview-failed",
						"Camera preview could not be started. Try again.",
					),
				);
				setStatus(CAMERA_STATUS.error);
				return;
			}

			streamRef.current = stream;
			// iOS Safari kills the camera on background/lock/call; surface it instead of a frozen preview.
			const onTrackEnded = () => {
				if (streamRef.current !== stream) return;
				releaseStream();
				setTorchSupported(false);
				setTorchEnabled(false);
				setError(
					createCameraError(
						"preview-failed",
						"The camera was interrupted. Start it again to continue.",
					),
				);
				setStatus(CAMERA_STATUS.error);
			};
			track.onended = onTrackEnded;
			trackEndedRef.current = track;
			video.srcObject = stream;
			video.muted = true;
			video.playsInline = true;

			try {
				await video.play();
			} catch (previewError) {
				if (requestId !== requestIdRef.current) return;
				logger.error("Camera preview failed", previewError);
				releaseStream();
				setError(
					createCameraError(
						"preview-failed",
						"Camera preview could not be started. Try again.",
					),
				);
				setStatus(CAMERA_STATUS.error);
				return;
			}

			if (requestId !== requestIdRef.current) {
				stopTracks(stream);
				return;
			}

			const settings = track.getSettings?.();
			const width = settings?.width ?? video.videoWidth;
			const height = settings?.height ?? video.videoHeight;
			const activeCameraId = settings?.deviceId ?? deviceId ?? null;
			selectedCameraIdRef.current = activeCameraId;
			setResolution(width > 0 && height > 0 ? { width, height } : null);

			try {
				const capabilities = track.getCapabilities?.();
				const torchCapabilities = capabilities as
					| (MediaTrackCapabilities & TorchCapabilities)
					| undefined;
				setTorchSupported(torchCapabilities?.torch === true);
			} catch {
				setTorchSupported(false);
			}

			// Go live before the slow device enumeration so preview + quality start immediately.
			setStatus(CAMERA_STATUS.live);

			try {
				const cameras = await navigator.mediaDevices.enumerateDevices();
				if (requestId !== requestIdRef.current) {
					stopTracks(stream);
					return;
				}
				const ids = cameras
					.filter((camera) => camera.kind === "videoinput" && camera.deviceId)
					.map((camera) => camera.deviceId);
				setCameraIds(ids);
				const index = ids.indexOf(activeCameraId ?? "");
				setActiveCameraIndex(index < 0 ? 0 : index);
			} catch (enumerateError) {
				if (requestId !== requestIdRef.current) {
					stopTracks(stream);
					return;
				}
				logger.warn("Could not enumerate cameras", enumerateError);
				setCameraIds([]);
				setActiveCameraIndex(0);
			}
		},
		[releaseStream],
	);

	const restorePhoto = useCallback(
		(restoredPhoto: CapturedPhoto) => {
			requestIdRef.current += 1;
			releaseStream();
			photoRef.current = restoredPhoto;
			setPhoto(restoredPhoto);
			setError(null);
			setStatus(CAMERA_STATUS.captured);
		},
		[releaseStream],
	);

	const capturePhoto =
		useCallback(async (): Promise<CapturedPhotoForAnalysis | null> => {
			const video = videoRef.current;
			const track = streamRef.current?.getVideoTracks()[0] ?? null;
			const frameWidth = video?.videoWidth ?? 0;
			const frameHeight = video?.videoHeight ?? 0;

			if (!video || !track || frameWidth === 0 || frameHeight === 0) {
				setError(
					createCameraError(
						"capture-not-ready",
						"Wait for the camera preview, then try again.",
					),
				);
				return null;
			}

			setStatus(CAMERA_STATUS.capturing);
			// Paint the capture state before the camera round trip so the tap is acknowledged.
			await new Promise<void>((resolve) => setTimeout(resolve, 0));

			try {
				if (video.requestVideoFrameCallback) {
					await new Promise<void>((resolve) => {
						video.requestVideoFrameCallback(() => resolve());
					});
				} else {
					await new Promise<void>((resolve) =>
						requestAnimationFrame(() => resolve()),
					);
				}

				const isIOS =
					/iphone|ipad|ipod/i.test(navigator.userAgent) ||
					(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
				// Safari's ImageCapture blob raised WebKitBlobResource errors; use video canvas.
				const useVideoCapture =
					isIOS || navigator.vendor === "Apple Computer, Inc.";
				const nativeAttempt = useVideoCapture
					? { photo: null, bitmap: null }
					: await captureNativePhoto(track);
				logger.debug("Camera capture path", {
					isIOS,
					isAppleWebKit: navigator.vendor === "Apple Computer, Inc.",
					useVideoCapture,
					mode: nativeAttempt.photo ? "ImageCapture" : "video-canvas",
					videoReadyState: video.readyState,
					videoWidth: video.videoWidth,
					videoHeight: video.videoHeight,
					trackReadyState: track.readyState,
					trackMuted: track.muted,
					nativeLuminance:
						APP_IS_DEVELOPMENT && nativeAttempt.bitmap
							? sampleMeanLuminance(nativeAttempt.bitmap)
							: null,
				});
				const fallback = nativeAttempt.photo
					? null
					: await encodeFrameToJpeg(
							async (context) => {
								context.drawImage(video, 0, 0, frameWidth, frameHeight);
								if (!useVideoCapture) return;
								// WebKit Bug 153588: prime video-to-canvas, let AVFoundation
								// publish a fresh frame, then draw the actual capture.
								await new Promise<void>((resolve) =>
									setTimeout(resolve, 1_000),
								);
								if (video.requestVideoFrameCallback) {
									await new Promise<void>((resolve) => {
										video.requestVideoFrameCallback(() => resolve());
									});
								}
								context.drawImage(video, 0, 0, frameWidth, frameHeight);
							},
							frameWidth,
							frameHeight,
						);
				const capturedPhoto = nativeAttempt.photo ?? fallback?.photo ?? null;

				if (!capturedPhoto) {
					setError(
						fallback?.error ??
							createCameraError(
								"capture-unsupported",
								"This browser cannot save photos. Try a different browser or device.",
							),
					);
					setStatus(CAMERA_STATUS.live);
					return null;
				}

				photoRef.current = capturedPhoto;
				setPhoto(capturedPhoto);
				requestIdRef.current += 1;
				releaseStream();
				setTorchSupported(false);
				setTorchEnabled(false);
				setError(null);
				setStatus(CAMERA_STATUS.captured);
				return nativeAttempt.bitmap
					? { ...capturedPhoto, analysisBitmap: nativeAttempt.bitmap }
					: capturedPhoto;
			} catch (captureError) {
				logger.error("Photo capture failed", captureError);
				setError(
					createCameraError(
						"capture-failed",
						"Photo could not be captured. Try again.",
					),
				);
				setStatus(CAMERA_STATUS.live);
				return null;
			}
		}, [releaseStream]);

	const retakePhoto = useCallback(async () => {
		photoRef.current = null;
		setPhoto(null);
		await startCamera(selectedCameraIdRef.current ?? undefined);
	}, [startCamera]);

	const switchCamera = useCallback(async () => {
		if (cameraIds.length < 2) return;
		const nextIndex = (activeCameraIndex + 1) % cameraIds.length;
		await startCamera(cameraIds[nextIndex]);
	}, [activeCameraIndex, cameraIds, startCamera]);

	const setTorch = useCallback(async (enabled: boolean) => {
		const track = streamRef.current?.getVideoTracks()[0];
		let capabilities: TorchCapabilities | undefined;
		try {
			capabilities = track?.getCapabilities?.() as
				| TorchCapabilities
				| undefined;
		} catch (capabilityError) {
			logger.warn("Could not read torch capability", capabilityError);
			setTorchSupported(false);
			setTorchEnabled(false);
			setError(
				createCameraError(
					"torch-failed",
					"Torch support could not be checked on this camera.",
				),
			);
			return false;
		}

		if (!track || capabilities?.torch !== true) {
			setTorchSupported(false);
			setTorchEnabled(false);
			setError(
				createCameraError(
					"torch-unsupported",
					"Torch is not available on this camera.",
				),
			);
			return false;
		}

		const requestId = ++torchRequestRef.current;
		// Reflect the requested state immediately; mobile torch round-trips are slow.
		setTorchEnabled(enabled);
		setTorchPending(true);
		try {
			const constraints: TorchConstraints = { advanced: [{ torch: enabled }] };
			await track.applyConstraints(constraints);
			if (
				requestId !== torchRequestRef.current ||
				streamRef.current?.getVideoTracks()[0] !== track
			)
				return false;
			const actualTorchState = track.getSettings().torch ?? enabled;
			setTorchEnabled(actualTorchState);
			setError(null);
			return actualTorchState;
		} catch (torchError) {
			if (requestId !== torchRequestRef.current) return false;
			logger.warn("Could not change torch state", torchError);
			// Revert to what the track actually reports, or the opposite of the failed request.
			try {
				const actualTorchState = track.getSettings().torch;
				setTorchEnabled(
					actualTorchState === undefined ? !enabled : actualTorchState,
				);
			} catch {
				setTorchEnabled(!enabled);
			}
			setError(
				createCameraError(
					"torch-failed",
					"Torch could not be changed on this camera.",
				),
			);
			return false;
		} finally {
			if (requestId === torchRequestRef.current) setTorchPending(false);
		}
	}, []);

	useEffect(
		() => () => {
			requestIdRef.current += 1;
			releaseStream();
		},
		[releaseStream],
	);

	return {
		videoRef,
		status,
		error,
		photo,
		torchSupported,
		torchEnabled,
		torchPending,
		resolution,
		canSwitchCamera: cameraIds.length > 1,
		startCamera,
		switchCamera,
		stopCamera,
		capturePhoto,
		restorePhoto,
		retakePhoto,
		setTorch,
	};
};
