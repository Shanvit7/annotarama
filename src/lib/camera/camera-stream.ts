import type { CameraTrackConstraints } from "@/lib/camera/camera-types";

export const requestCameraStream = (deviceId?: string) =>
	navigator.mediaDevices.getUserMedia({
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

export const enumerateCameras = () => navigator.mediaDevices.enumerateDevices();

export const stopTracks = (stream: MediaStream) => {
	stream.getTracks().forEach((track) => {
		track.stop();
	});
};

// Mobile frame callbacks can stall while camera hardware reconfigures.
// Keep the latest drawable frame usable instead of waiting forever.
export const waitForPreviewFrame = (video: HTMLVideoElement) =>
	new Promise<void>((resolve) => {
		let frameId: number | undefined;
		let animationId: number | undefined;
		const finish = () => {
			clearTimeout(timer);
			if (frameId !== undefined) video.cancelVideoFrameCallback(frameId);
			if (animationId !== undefined) cancelAnimationFrame(animationId);
			resolve();
		};
		const timer = setTimeout(finish, 250);
		if (video.requestVideoFrameCallback)
			frameId = video.requestVideoFrameCallback(finish);
		else animationId = requestAnimationFrame(finish);
	});
