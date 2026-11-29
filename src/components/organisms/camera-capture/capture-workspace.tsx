import type { ImageAnnotation } from "@annotorious/react";
import { AsciiFlowBackdrop } from "@/components/atoms/ascii-flow-backdrop";
import {
	CameraPreviewControls,
	CapturingOverlay,
} from "@/components/molecules/camera-preview-controls";
import { PhotoRestorePlaceholder } from "@/components/organisms/camera-capture/photo-restore-placeholder";
import {
	CameraLiveQuality,
	CapturedPhotoSummary,
} from "@/components/organisms/camera-live-quality";
import { ImageAnnotationEditor } from "@/components/organisms/image-annotation-editor";
import { CAMERA_STATUS, type useCamera } from "@/hooks/use-camera";
import {
	type CapturedPhotoQuality,
	type LiveQuality,
	QUALITY_STATUS,
} from "@/lib/camera/quality";
import type { PhotoDraftStatus } from "@/lib/photo-drafts";

const formatFileSize = (bytes: number) => {
	if (bytes < 1_000) return `${bytes} B`;
	const isMegabytes = bytes >= 1_000_000;
	const unitSize = isMegabytes ? 1_000_000 : 1_000;
	const unit = isMegabytes ? "MB" : "KB";
	return `${(bytes / unitSize).toFixed(1)} ${unit}`;
};

type CaptureWorkspaceProps = {
	camera: ReturnType<typeof useCamera>;
	isLive: boolean;
	isCaptured: boolean;
	isReviewingPhoto: boolean;
	liveQuality: LiveQuality;
	photoQuality: CapturedPhotoQuality | null;
	isAnalyzingPhoto: boolean;
	liveBorderClass: string;
	photoUrl: string | null;
	draftId: string | null;
	initialAnnotations: ImageAnnotation[];
	isPhotoSaving: boolean;
	draftStatus: PhotoDraftStatus;
	setDraftStatus: (status: PhotoDraftStatus) => void;
	onCapture: () => void;
	onRetake: () => void;
	onContinueToAnnotate: () => void;
};

const LiveQualityOverlay = ({
	isLive,
	quality,
	torchSupported,
	torchEnabled,
	torchPending,
}: {
	isLive: boolean;
	quality: LiveQuality;
	torchSupported: boolean;
	torchEnabled: boolean;
	torchPending: boolean;
}) => {
	if (!isLive) return null;
	if (quality.unavailable || quality.overall !== QUALITY_STATUS.good) {
		return (
			<CameraLiveQuality
				quality={quality}
				torchSupported={torchSupported}
				torchEnabled={torchEnabled}
				torchPending={torchPending}
			/>
		);
	}
	return (
		<p
			aria-live="polite"
			className="pointer-events-none absolute left-1/2 top-3 z-10 w-fit max-w-[calc(100%_-_1.5rem)] -translate-x-1/2 rounded-xl border border-success/40 bg-secondary/50 px-3 py-1.5 text-sm font-semibold text-surface shadow-sm backdrop-blur-sm"
		>
			Looks <span className="text-success-light/80">good</span> — take the photo
			now.
		</p>
	);
};

const IdleCameraBackdrop = ({
	isLive,
	isCaptured,
}: Pick<CaptureWorkspaceProps, "isLive" | "isCaptured">) =>
	!isLive && !isCaptured ? <AsciiFlowBackdrop /> : null;

const CapturedPhotoPreview = ({
	isCaptured,
	isReviewingPhoto,
	photo,
	photoUrl,
	draftId,
	initialAnnotations,
	isPhotoSaving,
	draftStatus,
	setDraftStatus,
	photoQuality,
	isAnalyzingPhoto,
	onRetake,
}: Pick<
	CaptureWorkspaceProps,
	| "isCaptured"
	| "isReviewingPhoto"
	| "photoUrl"
	| "draftId"
	| "initialAnnotations"
	| "isPhotoSaving"
	| "draftStatus"
	| "setDraftStatus"
	| "photoQuality"
	| "isAnalyzingPhoto"
	| "onRetake"
> & {
	photo: ReturnType<typeof useCamera>["photo"];
}) => {
	if (!isCaptured) return null;
	if (isPhotoSaving) {
		return (
			<>
				{photoUrl && photo && (
					<img
						src={photoUrl}
						width={photo.width}
						height={photo.height}
						alt=""
						className="absolute inset-0 size-full object-contain"
					/>
				)}
				<CapturingOverlay />
			</>
		);
	}
	if (photoUrl && photo) {
		const summary = (
			<CapturedPhotoSummary
				quality={photoQuality}
				isAnalyzing={isAnalyzingPhoto}
				onRetake={isReviewingPhoto ? undefined : onRetake}
				variant={isReviewingPhoto ? "overlay" : "panel"}
				width={photo.width}
				height={photo.height}
				fileSize={formatFileSize(photo.blob.size)}
				bytes={photo.blob.size}
			/>
		);
		if (isReviewingPhoto) {
			return (
				<>
					<img
						src={photoUrl}
						width={photo.width}
						height={photo.height}
						alt="Captured scene"
						className="absolute inset-0 size-full object-contain"
					/>
					{summary}
				</>
			);
		}
		return (
			<ImageAnnotationEditor
				imageUrl={photoUrl}
				imageWidth={photo.width}
				imageHeight={photo.height}
				draftId={draftId}
				initialAnnotations={initialAnnotations}
				draftStatus={draftStatus}
				setDraftStatus={setDraftStatus}
				photoDetails={summary}
			/>
		);
	}
	return (
		<p className="absolute inset-0 z-10 m-0 grid place-content-center p-4 text-regular leading-relaxed text-white/90 lg:text-base lg:leading-6">
			Preparing photo preview…
		</p>
	);
};

const getPreviewFrameClass = (
	isLive: boolean,
	isCaptured: boolean,
	liveBorderClass: string,
) =>
	`relative overflow-hidden text-center ${isLive ? `h-full w-full max-w-full flex-1 border-2 ${liveBorderClass} min-h-40` : "flex min-h-0 flex-1 flex-col"} ${isCaptured ? "bg-surface" : isLive ? "bg-secondary text-surface" : "bg-secondary text-surface"}`;

const CameraFocusGuide = ({ isLive }: { isLive: boolean }) =>
	isLive && (
		<div
			role="img"
			aria-label="Center framing guide. Does not control camera focus."
			data-camera-focus-guide
			className="pointer-events-none absolute left-1/2 top-1/2 z-[1] aspect-square w-[min(55vw,18rem)] -translate-x-1/2 -translate-y-1/2 text-surface/90 drop-shadow-sm"
		>
			<svg viewBox="0 0 100 100" aria-hidden="true" className="size-full">
				<path
					d="M 2 24 V 2 H 24 M 76 2 H 98 V 24 M 98 76 V 98 H 76 M 24 98 H 2 V 76"
					fill="none"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="1.5"
				/>
			</svg>
		</div>
	);

const CapturePreviewFrame = ({
	camera,
	isLive,
	isCaptured,
	isReviewingPhoto,
	liveQuality,
	liveBorderClass,
	photoUrl,
	draftId,
	initialAnnotations,
	isPhotoSaving,
	draftStatus,
	setDraftStatus,
	photoQuality,
	isAnalyzingPhoto,
	onRetake,
	onCapture,
	onContinueToAnnotate,
}: CaptureWorkspaceProps) => {
	const { photo, videoRef } = camera;
	const handleStart = () => void camera.startCamera();
	const handleSwitchCamera = () => void camera.switchCamera();
	const handleTorch = () => void camera.setTorch(!camera.torchEnabled);

	return (
		<div className={getPreviewFrameClass(isLive, isCaptured, liveBorderClass)}>
			<video
				ref={videoRef}
				autoPlay
				muted
				playsInline
				aria-label="Live camera preview"
				aria-hidden={!isLive}
				className={
					isLive || camera.status === CAMERA_STATUS.capturing
						? "absolute inset-0 size-full object-cover md:object-contain"
						: "hidden"
				}
			/>
			<CameraFocusGuide isLive={isLive} />
			<LiveQualityOverlay
				isLive={isLive}
				quality={liveQuality}
				torchSupported={camera.torchSupported}
				torchEnabled={camera.torchEnabled}
				torchPending={camera.torchPending}
			/>
			<IdleCameraBackdrop isLive={isLive} isCaptured={isCaptured} />
			<CapturedPhotoPreview
				isCaptured={isCaptured}
				isReviewingPhoto={isReviewingPhoto}
				photo={photo}
				photoUrl={photoUrl}
				draftId={draftId}
				initialAnnotations={initialAnnotations}
				isPhotoSaving={isPhotoSaving}
				draftStatus={draftStatus}
				setDraftStatus={setDraftStatus}
				photoQuality={photoQuality}
				isAnalyzingPhoto={isAnalyzingPhoto}
				onRetake={onRetake}
			/>
			<CameraPreviewControls
				status={camera.status}
				isPhotoProcessing={isAnalyzingPhoto || isPhotoSaving}
				isReviewingPhoto={isReviewingPhoto}
				canSwitchCamera={camera.canSwitchCamera}
				torchSupported={camera.torchSupported}
				torchEnabled={camera.torchEnabled}
				torchPending={camera.torchPending}
				onStart={handleStart}
				onCapture={onCapture}
				onSwitchCamera={handleSwitchCamera}
				onStop={camera.stopCamera}
				onTorch={handleTorch}
				onRetake={onRetake}
				onContinueToAnnotate={onContinueToAnnotate}
			/>
		</div>
	);
};

const CaptureWorkspace = (props: CaptureWorkspaceProps) => {
	const { isLive, isCaptured, isReviewingPhoto } = props;

	return (
		<section
			aria-label={
				isReviewingPhoto
					? "Review photo"
					: isCaptured
						? "Annotate photo"
						: "Capture an image"
			}
			className={`relative grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden ${isCaptured ? "bg-surface" : isLive ? "bg-transparent" : "bg-secondary"}`}
		>
			<div
				data-capture-workspace
				className="relative flex min-h-0 min-w-0 flex-col"
			>
				<div
					className={`flex min-h-0 min-w-0 flex-1 ${isLive ? "justify-center" : ""}`}
				>
					<CapturePreviewFrame {...props} />
				</div>
			</div>
		</section>
	);
};

type CaptureMainProps = CaptureWorkspaceProps & { isRestoring: boolean };

export const CaptureMain = ({
	isRestoring,
	...workspace
}: CaptureMainProps) => (
	<main className="mx-auto grid min-h-0 w-full min-w-0">
		{isRestoring ? (
			<PhotoRestorePlaceholder />
		) : (
			<CaptureWorkspace {...workspace} />
		)}
	</main>
);
