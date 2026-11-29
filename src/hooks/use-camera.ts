import { useCallback, useEffect, useRef, useState } from "react";
import {
	CAMERA_ERROR_CODE,
	createCameraError,
	mapCameraError,
} from "@/lib/camera/camera-errors";
import { CAMERA_STATUS } from "@/lib/camera/camera-state";
import {
	enumerateCameras,
	requestCameraStream,
	stopTracks,
	waitForPreviewFrame,
} from "@/lib/camera/camera-stream";
import {
	applyTorchConstraints,
	getTorchCapabilities,
} from "@/lib/camera/camera-torch";
import type {
	CameraError,
	CameraResolution,
	CameraStatus,
	CapturedPhoto,
	CapturedPhotoForAnalysis,
	TorchCapabilities,
} from "@/lib/camera/camera-types";
import {
	captureNativePhoto,
	encodeFrameToJpeg,
	getMaxPhotoResolution,
	sampleMeanLuminance,
} from "@/lib/camera/capture-photo";
import { APP_IS_DEVELOPMENT } from "@/lib/constants";
import { logger } from "@/lib/logger";

export { CAMERA_STATUS };
export { mapCameraError };
export type {
	CameraError,
	CameraResolution,
	CameraStatus,
	CapturedPhoto,
} from "@/lib/camera/camera-types";
export { getMaxPhotoResolution };

type TorchState = {
	supported: boolean;
	enabled: boolean | null;
	requested: boolean;
	pending: boolean;
};

export const useCamera = () => {
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const trackEndedRef = useRef<MediaStreamTrack | null>(null);
	const photoRef = useRef<CapturedPhoto | null>(null);
	const requestIdRef = useRef(0);
	const torchRequestRef = useRef(0);
	const torchPendingRef = useRef(false);
	const [status, setStatus] = useState<CameraStatus>(CAMERA_STATUS.idle);
	const [error, setError] = useState<CameraError | null>(null);
	const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
	const [torchState, setTorchState] = useState<TorchState>({
		supported: false,
		enabled: false,
		requested: false,
		pending: false,
	});
	const updateTorchState = useCallback(
		(patch: Partial<TorchState>) =>
			setTorchState((current) => ({ ...current, ...patch })),
		[],
	);
	const {
		supported: torchSupported,
		enabled: torchEnabled,
		requested: torchRequested,
		pending: torchPending,
	} = torchState;
	const [resolution, setResolution] = useState<CameraResolution | null>(null);
	const [cameraIds, setCameraIds] = useState<string[]>([]);
	const [activeCameraIndex, setActiveCameraIndex] = useState(0);
	const selectedCameraIdRef = useRef<string | null>(null);

	const releaseStream = useCallback(() => {
		torchRequestRef.current += 1;
		torchPendingRef.current = false;
		updateTorchState({ pending: false, requested: false });
		if (trackEndedRef.current) trackEndedRef.current.onended = null;
		trackEndedRef.current = null;
		const stream = streamRef.current;
		streamRef.current = null;
		if (stream) stopTracks(stream);

		if (videoRef.current?.srcObject === stream) {
			videoRef.current.srcObject = null;
		}
	}, [updateTorchState]);

	const stopCamera = useCallback(() => {
		requestIdRef.current += 1;
		releaseStream();
		updateTorchState({ supported: false });
		updateTorchState({ enabled: false });
		setResolution(null);
		setError(null);
		setStatus(photoRef.current ? CAMERA_STATUS.captured : CAMERA_STATUS.idle);
	}, [releaseStream, updateTorchState]);

	const startCamera = useCallback(
		async (deviceId?: string) => {
			requestIdRef.current += 1;
			const requestId = requestIdRef.current;
			releaseStream();
			photoRef.current = null;
			setPhoto(null);
			updateTorchState({ supported: false });
			updateTorchState({ enabled: false });
			setResolution(null);
			setError(null);
			setStatus(CAMERA_STATUS.requesting);

			if (
				typeof navigator === "undefined" ||
				!navigator.mediaDevices?.getUserMedia
			) {
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.unsupported,
						"Camera access is unavailable here. Use a supported browser on HTTPS or localhost.",
					),
				);
				setStatus(CAMERA_STATUS.error);
				return;
			}

			let stream: MediaStream;
			try {
				stream = await requestCameraStream(deviceId);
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
						CAMERA_ERROR_CODE.previewFailed,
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
				requestIdRef.current += 1;
				releaseStream();
				updateTorchState({ supported: false });
				updateTorchState({ enabled: false });
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.previewFailed,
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
						CAMERA_ERROR_CODE.previewFailed,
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
			updateTorchState({ enabled: settings?.torch ?? null });

			try {
				const torchCapabilities = getTorchCapabilities(track);
				updateTorchState({ supported: torchCapabilities?.torch === true });
			} catch {
				updateTorchState({ supported: false });
			}

			// Go live before the slow device enumeration so preview + quality start immediately.
			setStatus(CAMERA_STATUS.live);

			try {
				const cameras = await enumerateCameras();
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
		[releaseStream, updateTorchState],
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
						CAMERA_ERROR_CODE.captureNotReady,
						"Wait for the camera preview, then try again.",
					),
				);
				return null;
			}

			const requestId = requestIdRef.current;
			const isCurrentCapture = () =>
				requestId === requestIdRef.current &&
				streamRef.current?.getVideoTracks()[0] === track;
			setError(null);
			setStatus(CAMERA_STATUS.capturing);
			// Paint the capture state before the camera round trip so the tap is acknowledged.
			await new Promise<void>((resolve) => setTimeout(resolve, 0));

			try {
				await waitForPreviewFrame(video);
				if (!isCurrentCapture()) return null;

				const isIOS =
					/iphone|ipad|ipod/i.test(navigator.userAgent) ||
					(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
				// Safari's ImageCapture blob raised WebKitBlobResource errors; use video canvas.
				const useVideoCapture =
					isIOS || navigator.vendor === "Apple Computer, Inc.";
				const nativeAttempt = useVideoCapture
					? { photo: null, bitmap: null }
					: await captureNativePhoto(track);
				if (!isCurrentCapture()) {
					nativeAttempt.bitmap?.close();
					return null;
				}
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
								await waitForPreviewFrame(video);
								context.drawImage(video, 0, 0, frameWidth, frameHeight);
							},
							frameWidth,
							frameHeight,
						);
				if (!isCurrentCapture()) {
					nativeAttempt.bitmap?.close();
					return null;
				}
				const capturedPhoto = nativeAttempt.photo ?? fallback?.photo ?? null;

				if (!capturedPhoto) {
					setError(
						fallback?.error ??
							createCameraError(
								CAMERA_ERROR_CODE.captureUnsupported,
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
				updateTorchState({ supported: false });
				updateTorchState({ enabled: false });
				setError(null);
				setStatus(CAMERA_STATUS.captured);
				return nativeAttempt.bitmap
					? { ...capturedPhoto, analysisBitmap: nativeAttempt.bitmap }
					: capturedPhoto;
			} catch (captureError) {
				if (!isCurrentCapture()) return null;
				logger.error("Photo capture failed", captureError);
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.captureFailed,
						"Photo could not be captured. Try again.",
					),
				);
				setStatus(CAMERA_STATUS.live);
				return null;
			}
		}, [releaseStream, updateTorchState]);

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

	const setTorch = useCallback(
		async (enabled: boolean) => {
			if (torchPendingRef.current) return false;
			const track = streamRef.current?.getVideoTracks()[0];
			let capabilities:
				| (MediaTrackCapabilities & TorchCapabilities)
				| undefined;
			try {
				capabilities = track ? getTorchCapabilities(track) : undefined;
			} catch (capabilityError) {
				logger.warn("Could not read torch capability", capabilityError);
				updateTorchState({ supported: false });
				updateTorchState({ enabled: false });
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.torchFailed,
						"Torch support could not be checked on this camera.",
					),
				);
				return false;
			}

			if (!track || capabilities?.torch !== true) {
				updateTorchState({ supported: false });
				updateTorchState({ enabled: false });
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.torchUnsupported,
						"Torch is not available on this camera.",
					),
				);
				return false;
			}

			const requestId = ++torchRequestRef.current;
			// Acknowledge immediately, but only report enabled after hardware confirms.
			torchPendingRef.current = true;
			updateTorchState({ pending: true });
			updateTorchState({ requested: enabled });
			try {
				const actualTorchState = await applyTorchConstraints(track, enabled);
				if (
					requestId !== torchRequestRef.current ||
					streamRef.current?.getVideoTracks()[0] !== track
				)
					return false;
				updateTorchState({ enabled: actualTorchState ?? null });
				setError(
					actualTorchState !== undefined && actualTorchState !== enabled
						? createCameraError(
								CAMERA_ERROR_CODE.torchFailed,
								`The camera reports the torch is still ${actualTorchState ? "on" : "off"}. Try again or stop the camera.`,
							)
						: null,
				);
				return actualTorchState;
			} catch (torchError) {
				if (requestId !== torchRequestRef.current) return false;
				logger.warn("Could not change torch state", torchError);
				// Re-read after a failure; an old confirmation may no longer be current.
				try {
					updateTorchState({ enabled: track.getSettings().torch ?? null });
				} catch {
					updateTorchState({ enabled: null });
				}
				setError(
					createCameraError(
						CAMERA_ERROR_CODE.torchFailed,
						"Torch could not be changed on this camera.",
					),
				);
				return false;
			} finally {
				if (requestId === torchRequestRef.current) {
					torchPendingRef.current = false;
					updateTorchState({ pending: false });
				}
			}
		},
		[updateTorchState],
	);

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
		torchRequested,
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
