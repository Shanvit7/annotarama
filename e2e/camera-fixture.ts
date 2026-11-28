import type { Page } from "@playwright/test";

export const installSyntheticCamera = async (page: Page) => {
	await page.addInitScript(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 640;
		canvas.height = 480;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Canvas is unavailable");
		context.fillStyle = "#dce1e6";
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = "#354655";
		context.fillRect(80, 60, 480, 360);
		let frame = 0;
		setInterval(() => context.fillRect(frame++ % canvas.width, 0, 1, 1), 50);
		navigator.mediaDevices.getUserMedia = async () => {
			const stream = canvas.captureStream(30);
			const track = stream.getVideoTracks()[0];
			track.getCapabilities = () => ({ width: { max: 640 }, height: { max: 480 } });
			track.applyConstraints = async () => {};
			return stream;
		};
		navigator.mediaDevices.enumerateDevices = async () => [
			{ kind: "videoinput", deviceId: "test-camera" } as MediaDeviceInfo,
		];
	});
};
