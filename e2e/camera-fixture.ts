import type { Page } from "@playwright/test";

type SyntheticCameraFixtureState = {
	activeCamera: string;
	previewConstraintRequests: number;
	previewRequest: {
		width: number | null;
		height: number | null;
		resizeMode: string | null;
	} | null;
	nativeBlob: Blob | null;
	nativePhotoSettings: { imageWidth: number; imageHeight: number } | null;
	torch: boolean;
	holdTorch: boolean;
	omitTorchSetting: boolean;
	leaveTorchUnchanged: boolean;
	rejectTorch: boolean;
	lastTorchConstraints: MediaTrackConstraints | null;
	releaseTorch?: () => void;
	holdNativePhoto: boolean;
	nativeCaptureStarted: boolean;
	releaseNativePhoto?: () => void;
};

declare global {
	interface Window {
		cameraFixtureState?: SyntheticCameraFixtureState;
	}
}

export const installSyntheticCamera = async (
	page: Page,
	withNativePhoto = false,
	withTorch = false,
	rejectMaxStill = false,
	denyFirstRequest = false,
	softScene = false,
	omitTorchSetting = false,
	leaveTorchUnchanged = false,
) => {
	await page.addInitScript(
		async ({
			nativePhotoEnabled,
			torchEnabled,
			rejectMax,
			denyFirstRequest,
			softScene,
			omitTorchSetting,
			leaveTorchUnchanged,
		}) => {
			// Real sensors see texture. Flat rectangles read as a soft image at
			// native resolution, which would skew sharpness verdicts either way.
			const paintScene = (
				target: CanvasRenderingContext2D,
				width: number,
				height: number,
				cell: number,
			) => {
				target.fillStyle = "#dce1e6";
				target.fillRect(0, 0, width, height);
				target.fillStyle = "#354655";
				for (let y = 0; y < height; y += cell) {
					for (let x = 0; x < width; x += cell) {
						if ((x / cell + y / cell) % 2 === 0) {
							target.fillRect(x, y, cell, cell);
						}
					}
				}
			};
			const canvas = document.createElement("canvas");
			canvas.width = 640;
			canvas.height = 480;
			const context = canvas.getContext("2d");
			if (!context) throw new Error("Canvas is unavailable");
			paintScene(context, canvas.width, canvas.height, softScene ? 512 : 16);
			const nativeBlob = nativePhotoEnabled
				? await new Promise<Blob>((resolve, reject) => {
						const nativePhotoCanvas = document.createElement("canvas");
						nativePhotoCanvas.width = 4032;
						nativePhotoCanvas.height = 3024;
						const nativePhotoContext = nativePhotoCanvas.getContext("2d");
						if (!nativePhotoContext) {
							reject(new Error("Native photo fixture unavailable"));
							return;
						}
						paintScene(
							nativePhotoContext,
							nativePhotoCanvas.width,
							nativePhotoCanvas.height,
							16,
						);
						nativePhotoCanvas.toBlob(
							(blob) =>
								blob ? resolve(blob) : reject(new Error("Fixture JPEG failed")),
							"image/jpeg",
						);
					})
				: null;
			const state: SyntheticCameraFixtureState = {
				activeCamera: "rear-camera",
				previewConstraintRequests: 0,
				previewRequest: null,
				nativeBlob,
				nativePhotoSettings: null,
				torch: false,
				holdTorch: false,
				omitTorchSetting,
				leaveTorchUnchanged,
				holdNativePhoto: false,
				nativeCaptureStarted: false,
				rejectTorch: false,
				lastTorchConstraints: null,
			};
			window.cameraFixtureState = state;
			if (nativeBlob) {
				const FixtureImageCapture = class {
					getPhotoCapabilities = async () => ({
						imageWidth: { max: 4032 },
						imageHeight: { max: 3024 },
					});
					takePhoto = async (settings?: {
						imageWidth: number;
						imageHeight: number;
					}) => {
						if (state.holdNativePhoto) {
							state.nativeCaptureStarted = true;
							await new Promise<void>((resolve) => {
								state.releaseNativePhoto = resolve;
							});
						}
						if (
							rejectMax &&
							settings?.imageWidth === 4032 &&
							settings?.imageHeight === 3024
						) {
							throw new Error("Unsupported still-photo settings");
						}
						state.nativePhotoSettings = settings ?? null;
						return nativeBlob;
					};
				};
				Object.defineProperty(window, "ImageCapture", {
					configurable: true,
					value: FixtureImageCapture,
				});
			}
			let frame = 0;
			setInterval(() => context.fillRect(frame++ % canvas.width, 0, 1, 1), 50);
			const syntheticGetUserMedia = async (
				constraints: MediaStreamConstraints | undefined,
			) => {
				const video = constraints?.video;
				const videoConstraints =
					video && typeof video === "object" ? video : {};
				const getIdeal = (value: ConstrainULong | undefined) =>
					typeof value === "number" ? value : (value?.ideal ?? null);
				const resizeMode = (
					videoConstraints as MediaTrackConstraints & {
						resizeMode?: ConstrainDOMString;
					}
				).resizeMode;
				state.previewRequest ??= {
					width: getIdeal(videoConstraints.width),
					height: getIdeal(videoConstraints.height),
					resizeMode:
						typeof resizeMode === "string"
							? resizeMode
							: Array.isArray(resizeMode)
								? (resizeMode[0] ?? null)
								: (resizeMode?.ideal?.toString() ?? null),
				};
				const deviceId = videoConstraints.deviceId;
				state.activeCamera =
					typeof deviceId === "object" && "exact" in deviceId
						? (deviceId.exact?.toString() ?? "rear-camera")
						: "rear-camera";
				const isFrontCamera = state.activeCamera === "front-camera";
				if (isFrontCamera) {
					canvas.width = 1920;
					canvas.height = 1080;
				}
				const { width: previewWidth, height: previewHeight } = canvas;
				paintScene(context, previewWidth, previewHeight, softScene ? 512 : 16);
				const stream = canvas.captureStream(30);
				const track = stream.getVideoTracks()[0];
				track.getCapabilities = () => ({
					width: { max: 640 },
					height: { max: 480 },
					...(torchEnabled ? { torch: true } : {}),
				});
				const getSettings = track.getSettings.bind(track);
				track.getSettings = () => ({
					...getSettings(),
					deviceId: state.activeCamera,
					...(torchEnabled && !state.omitTorchSetting
						? { torch: state.torch }
						: {}),
				});
				track.getConstraints = () => ({
					width: { ideal: 640 },
					height: { ideal: 480 },
				});
				track.applyConstraints = async (
					nextConstraints: MediaTrackConstraints & {
						advanced?: Array<MediaTrackConstraintSet & { torch?: boolean }>;
					} = {},
				) => {
					state.lastTorchConstraints = nextConstraints;
					if (nextConstraints.width || nextConstraints.height) {
						state.previewConstraintRequests++;
					}
					const torch = nextConstraints.advanced?.[0]?.torch;
					if (typeof torch !== "boolean") return;
					// Torch round-trips reconfigure the camera on real devices.
					if (state.holdTorch) {
						await new Promise<void>((resolve) => {
							state.releaseTorch = resolve;
						});
					} else {
						await new Promise((resolve) => setTimeout(resolve, 400));
					}
					if (state.rejectTorch) throw new Error("Torch unavailable");
					if (!state.leaveTorchUnchanged) state.torch = torch;
				};
				return stream;
			};
			let requests = 0;
			navigator.mediaDevices.getUserMedia = async (constraints) => {
				requests += 1;
				if (denyFirstRequest && requests === 1) {
					throw new DOMException("Permission denied", "NotAllowedError");
				}
				return await syntheticGetUserMedia(constraints);
			};
			navigator.mediaDevices.enumerateDevices = async () => [
				{ kind: "videoinput", deviceId: "rear-camera" } as MediaDeviceInfo,
				{ kind: "videoinput", deviceId: "front-camera" } as MediaDeviceInfo,
			];
		},
		{
			nativePhotoEnabled: withNativePhoto,
			torchEnabled: withTorch,
			rejectMax: rejectMaxStill,
			denyFirstRequest,
			softScene,
			omitTorchSetting,
			leaveTorchUnchanged,
		},
	);
};
