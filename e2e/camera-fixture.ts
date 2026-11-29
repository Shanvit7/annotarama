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
) => {
	await page.addInitScript(
		async ({ nativePhotoEnabled, torchEnabled }) => {
		const canvas = document.createElement("canvas");
		canvas.width = 640;
		canvas.height = 480;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Canvas is unavailable");
		context.fillStyle = "#dce1e6";
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = "#354655";
		context.fillRect(80, 60, 480, 360);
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
					nativePhotoContext.fillStyle = "#dce1e6";
					nativePhotoContext.fillRect(
						0,
						0,
						nativePhotoCanvas.width,
						nativePhotoCanvas.height,
					);
					nativePhotoContext.fillStyle = "#354655";
					nativePhotoContext.fillRect(504, 378, 3024, 2268);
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
		};
		window.cameraFixtureState = state;
		if (nativeBlob) {
			const FixtureImageCapture = class {
				constructor(_track: MediaStreamTrack) {}
				getPhotoCapabilities = async () => ({
					imageWidth: { max: 4032 },
					imageHeight: { max: 3024 },
				});
				takePhoto = async (
					settings?: { imageWidth: number; imageHeight: number },
				) => {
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
		navigator.mediaDevices.getUserMedia = async (constraints) => {
			const video = constraints?.video;
			const videoConstraints =
				video && typeof video === "object" ? video : {};
			const getIdeal = (value: ConstrainULong | undefined) =>
				typeof value === "number" ? value : value?.ideal ?? null;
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
							: resizeMode?.ideal?.toString() ?? null,
			};
			const deviceId = videoConstraints.deviceId;
			state.activeCamera =
				typeof deviceId === "object" && "exact" in deviceId
					? deviceId.exact?.toString() ?? "rear-camera"
					: "rear-camera";
			const isFrontCamera = state.activeCamera === "front-camera";
			if (isFrontCamera) {
				canvas.width = 1920;
				canvas.height = 1080;
			}
			const { width: previewWidth, height: previewHeight } = canvas;
			context.fillStyle = "#dce1e6";
			context.fillRect(0, 0, previewWidth, previewHeight);
			context.fillStyle = "#354655";
			context.fillRect(
				previewWidth * 0.125,
				previewHeight * 0.125,
				previewWidth * 0.75,
				previewHeight * 0.75,
			);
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
				...(torchEnabled ? { torch: state.torch } : {}),
			});
			track.applyConstraints = async (
				nextConstraints: MediaTrackConstraints & {
					advanced?: Array<MediaTrackConstraintSet & { torch?: boolean }>;
				} = {},
			) => {
				if (nextConstraints.width || nextConstraints.height) {
					state.previewConstraintRequests++;
				}
				const torch = nextConstraints.advanced?.[0]?.torch;
				if (typeof torch !== "boolean") return;
				// Torch round-trips reconfigure the camera on real devices.
				await new Promise((resolve) => setTimeout(resolve, 400));
				state.torch = torch;
			};
			return stream;
		};
		navigator.mediaDevices.enumerateDevices = async () => [
			{ kind: "videoinput", deviceId: "rear-camera" } as MediaDeviceInfo,
			{ kind: "videoinput", deviceId: "front-camera" } as MediaDeviceInfo,
		];
		},
		{ nativePhotoEnabled: withNativePhoto, torchEnabled: withTorch },
	);
};
