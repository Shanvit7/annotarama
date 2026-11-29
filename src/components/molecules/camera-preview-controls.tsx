import {
	Camera,
	CircleHelp,
	LoaderCircle,
	Square,
	SwitchCamera,
	Zap,
	ZapOff,
} from "lucide-react";
import {
	CAMERA_STATUS,
	type CameraError,
	type CameraStatus,
} from "@/hooks/use-camera";

type CameraPreviewControlsProps = {
	status: CameraStatus;
	error: CameraError | null;
	isPhotoProcessing: boolean;
	canSwitchCamera: boolean;
	torchSupported: boolean;
	torchEnabled: boolean | null;
	torchRequested: boolean;
	torchPending: boolean;
	onStart: () => void;
	onCapture: () => void;
	isReviewingPhoto: boolean;
	onRetake: () => void;
	onContinueToAnnotate: () => void;
	onSwitchCamera: () => void;
	onStop: () => void;
	onTorch: () => void;
};

export const CapturingOverlay = () => (
	<output
		aria-live="polite"
		className="absolute inset-0 z-20 grid place-items-center bg-secondary/60 p-6 text-surface"
	>
		<div className="relative flex flex-col items-center gap-3 text-center">
			<div className="grid size-16 place-items-center rounded-full border-2 border-surface/80 bg-secondary/50 shadow-lg">
				<LoaderCircle aria-hidden="true" className="size-8 animate-spin" />
			</div>
			<p className="m-0 text-medium font-semibold">Capturing photo…</p>
			<p className="m-0 text-sm">Hold camera steady.</p>
		</div>
	</output>
);

type CameraStartPromptProps = Pick<
	CameraPreviewControlsProps,
	"status" | "error" | "onStart"
>;

const CameraStartPrompt = ({
	status,
	error,
	onStart,
}: CameraStartPromptProps) => (
	<div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-secondary/15 p-4">
		<p
			id="camera-start-message"
			role={status === CAMERA_STATUS.error ? "alert" : undefined}
			className="m-0 max-w-xs font-sans text-base leading-6 text-surface"
		>
			{status === CAMERA_STATUS.error && error
				? error.message
				: status === CAMERA_STATUS.requesting
					? "Allow camera access in your browser if asked."
					: "Start the camera to see a live preview."}
		</p>
		<button
			type="button"
			disabled={status === CAMERA_STATUS.requesting}
			aria-describedby="camera-start-message"
			onClick={onStart}
			className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-surface px-6 font-sans font-semibold text-primary shadow-sm transition-colors hover:bg-primary-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-70"
		>
			<Camera aria-hidden="true" className="size-5" />
			{status === CAMERA_STATUS.requesting
				? "Starting camera..."
				: status === CAMERA_STATUS.error
					? "Try again"
					: "Start camera"}
		</button>
	</div>
);

type LiveCameraButtonsProps = Pick<
	CameraPreviewControlsProps,
	| "canSwitchCamera"
	| "torchSupported"
	| "torchEnabled"
	| "torchRequested"
	| "torchPending"
	| "error"
	| "onCapture"
	| "onSwitchCamera"
	| "onStop"
	| "onTorch"
>;

const getTorchLabel = (
	pending: boolean,
	requested: boolean,
	enabled: boolean | null,
	nextEnabled: boolean,
) => {
	if (pending) return requested ? "Turning torch on…" : "Turning torch off…";
	if (enabled === null)
		return `Request torch ${nextEnabled ? "on" : "off"} (state unknown)`;
	return enabled ? "Turn torch off" : "Turn torch on";
};

const getTorchIcon = (pending: boolean, enabled: boolean | null) => {
	if (pending)
		return <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />;
	if (enabled === null)
		return <CircleHelp aria-hidden="true" className="size-5" />;
	return enabled ? (
		<Zap aria-hidden="true" className="size-5" />
	) : (
		<ZapOff aria-hidden="true" className="size-5" />
	);
};

const LiveCameraButtons = ({
	canSwitchCamera,
	torchSupported,
	torchEnabled,
	torchRequested,
	torchPending,
	error,
	onCapture,
	onStop,
	onSwitchCamera,
	onTorch,
}: LiveCameraButtonsProps) => {
	const nextTorchEnabled = !(torchEnabled ?? torchRequested);
	const controlMessage =
		error?.message ??
		(torchSupported && torchEnabled === null
			? "Torch state unavailable. You can request on or off, or stop the camera."
			: null);

	return (
		<div className="absolute inset-x-0 bottom-3 z-10 flex flex-col items-center gap-2 px-3">
			{controlMessage && (
				<output
					id="camera-control-message"
					className="m-0 max-w-sm rounded-xl bg-secondary/85 px-3 py-2 text-sm leading-5 text-surface"
				>
					{controlMessage}
				</output>
			)}
			<div className="flex items-center gap-5 rounded-full bg-secondary/85 p-2 text-surface">
				<button
					type="button"
					onClick={onStop}
					aria-label="Stop camera"
					className="grid size-12 cursor-pointer place-items-center rounded-full hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
				>
					<Square aria-hidden="true" className="size-5" />
				</button>
				<button
					type="button"
					onClick={onCapture}
					aria-label="Capture photo"
					className="grid size-16 cursor-pointer place-items-center rounded-full border-4 border-surface bg-surface/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-surface/40"
				>
					<span
						aria-hidden="true"
						className="size-12 rounded-full bg-surface"
					/>
				</button>
				{canSwitchCamera && (
					<button
						type="button"
						onClick={onSwitchCamera}
						aria-label="Switch camera"
						className="grid size-12 cursor-pointer place-items-center rounded-full hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						<SwitchCamera aria-hidden="true" className="size-5" />
					</button>
				)}
				{torchSupported && (
					<button
						type="button"
						onClick={onTorch}
						disabled={torchPending}
						aria-busy={torchPending}
						aria-pressed={torchEnabled ?? "mixed"}
						aria-describedby={
							controlMessage ? "camera-control-message" : undefined
						}
						aria-label={getTorchLabel(
							torchPending,
							torchRequested,
							torchEnabled,
							nextTorchEnabled,
						)}
						className="grid size-12 cursor-pointer place-items-center rounded-full hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait"
					>
						{getTorchIcon(torchPending, torchEnabled)}
					</button>
				)}
			</div>
		</div>
	);
};

const PhotoReviewButtons = ({
	isPhotoProcessing,
	onRetake,
	onContinueToAnnotate,
}: Pick<
	CameraPreviewControlsProps,
	"isPhotoProcessing" | "onRetake" | "onContinueToAnnotate"
>) => (
	<div className="absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
		<div className="inline-flex items-center gap-2 rounded-full bg-secondary/85 p-2 text-surface">
			<button
				type="button"
				disabled={isPhotoProcessing}
				onClick={onRetake}
				className="min-h-12 cursor-pointer rounded-full border border-surface/30 px-4 text-sm font-medium text-surface transition-colors hover:bg-surface/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
			>
				Retake photo
			</button>
			<button
				type="button"
				disabled={isPhotoProcessing}
				onClick={onContinueToAnnotate}
				className="min-h-12 cursor-pointer rounded-full bg-primary px-4 text-sm font-semibold text-surface transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
			>
				Continue to annotate
			</button>
		</div>
	</div>
);

export const CameraPreviewControls = ({
	status,
	error,
	isPhotoProcessing,
	isReviewingPhoto,
	onRetake,
	onContinueToAnnotate,
	canSwitchCamera,
	torchSupported,
	torchEnabled,
	torchRequested,
	torchPending,
	onStart,
	onCapture,
	onSwitchCamera,
	onStop,
	onTorch,
}: CameraPreviewControlsProps) => {
	if (status === CAMERA_STATUS.captured) {
		return isReviewingPhoto ? (
			<PhotoReviewButtons
				isPhotoProcessing={isPhotoProcessing}
				onRetake={onRetake}
				onContinueToAnnotate={onContinueToAnnotate}
			/>
		) : null;
	}
	if (status === CAMERA_STATUS.capturing) return <CapturingOverlay />;
	if (status !== CAMERA_STATUS.live) {
		return (
			<CameraStartPrompt status={status} error={error} onStart={onStart} />
		);
	}
	return (
		<LiveCameraButtons
			{...{
				canSwitchCamera,
				torchSupported,
				torchEnabled,
				torchRequested,
				torchPending,
				error,
				onCapture,
				onStop,
				onSwitchCamera,
				onTorch,
			}}
		/>
	);
};
