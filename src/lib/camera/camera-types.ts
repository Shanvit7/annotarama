export type CameraStatus =
	| "idle"
	| "requesting"
	| "live"
	| "capturing"
	| "captured"
	| "error";

export type CameraErrorCode =
	| "unsupported"
	| "permission-denied"
	| "camera-not-found"
	| "camera-in-use"
	| "constraints-unsupported"
	| "preview-failed"
	| "capture-not-ready"
	| "capture-unsupported"
	| "capture-failed"
	| "torch-unsupported"
	| "torch-failed"
	| "unknown";

export type CameraError = {
	code: CameraErrorCode;
	message: string;
};

export type CapturedPhoto = {
	blob: Blob;
	width: number;
	height: number;
};

export type CapturedPhotoForAnalysis = CapturedPhoto & {
	analysisBitmap?: ImageBitmap;
};

export type CameraResolution = { width: number; height: number };
export type TorchCapabilities = { torch?: boolean };
export type TorchConstraints = Omit<MediaTrackConstraints, "advanced"> & {
	advanced?: Array<MediaTrackConstraintSet & { torch?: boolean }>;
};
export type CameraTrackConstraints = MediaTrackConstraints & {
	resizeMode?: ConstrainDOMString;
};
export type NativePhotoCapture = {
	photo: CapturedPhoto | null;
	bitmap: ImageBitmap | null;
};
