import type { CameraError, CameraErrorCode } from "@/lib/camera/camera-types";

export const CAMERA_ERROR_CODE = {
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
} as const satisfies Record<string, CameraErrorCode>;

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

export const createCameraError = (
	code: CameraErrorCode,
	message: string,
): CameraError => ({
	code,
	message,
});
