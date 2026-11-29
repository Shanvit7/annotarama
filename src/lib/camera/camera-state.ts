import type { CameraStatus } from "@/lib/camera/camera-types";

export const CAMERA_STATUS = {
	idle: "idle",
	requesting: "requesting",
	live: "live",
	capturing: "capturing",
	captured: "captured",
	error: "error",
} as const satisfies Record<CameraStatus, CameraStatus>;
