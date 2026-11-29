import type { ImageAnnotation } from "@annotorious/react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "@yusufceng1z/ding-react";
import { useEffect, useState } from "react";
import { CaptureMain } from "@/components/organisms/camera-capture/capture-workspace";
import { CAMERA_STATUS, useCamera } from "@/hooks/use-camera";
import { useLiveImageQuality } from "@/hooks/use-live-image-quality";
import { assessCapturedPhoto } from "@/lib/camera/captured-photo-quality";
import {
	type CapturedPhotoQuality,
	type LiveQuality,
	QUALITY_STATUS,
	type QualityStatus,
} from "@/lib/camera/quality";
import { TOAST_DURATION_MS } from "@/lib/constants";
import { logger } from "@/lib/logger";
import {
	deletePhotoDraft,
	getOrCreatePhotoSessionId,
	loadPhotoDraft,
	PHOTO_DRAFT_STAGE,
	PHOTO_DRAFT_STATUS,
	type PhotoDraftStatus,
	savePhotoDraft,
	setPhotoDraftStage,
} from "@/lib/photo-drafts";

const liveBorderClasses: Record<QualityStatus, string> = {
	good: "border-success",
	warning: "border-amber-400",
	poor: "border-error",
	unknown: "border-surface/50",
};

const getLiveBorderClass = (quality: LiveQuality) =>
	liveBorderClasses[
		quality.unavailable ? QUALITY_STATUS.unknown : quality.overall
	];

export const CameraCapture = () => {
	const camera = useCamera();
	const navigate = useNavigate();
	const {
		videoRef,
		status,
		error,
		photo,
		capturePhoto,
		restorePhoto,
		retakePhoto,
	} = camera;
	const [draftId, setDraftId] = useState<string | null>(null);
	const [initialAnnotations, setInitialAnnotations] = useState<
		ImageAnnotation[]
	>([]);
	const [draftStatus, setDraftStatus] = useState<PhotoDraftStatus>(
		PHOTO_DRAFT_STATUS.saved,
	);
	const [isPhotoSaving, setIsPhotoSaving] = useState(false);
	const [isRestoring, setIsRestoring] = useState(true);
	const [photoUrl, setPhotoUrl] = useState<string | null>(null);
	const [photoQuality, setPhotoQuality] = useState<CapturedPhotoQuality | null>(
		null,
	);
	const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
	const isLive = status === CAMERA_STATUS.live;
	const isCaptured = status === CAMERA_STATUS.captured && photo !== null;
	const isReviewingPhoto = isCaptured;
	const liveQuality = useLiveImageQuality(
		videoRef,
		isLive && !camera.torchPending,
	);
	const liveBorderClass = getLiveBorderClass(liveQuality);
	const handleCapture = async () => {
		setPhotoQuality(null);
		setIsAnalyzingPhoto(true);
		setIsPhotoSaving(Boolean(draftId));
		setDraftStatus(
			draftId ? PHOTO_DRAFT_STATUS.saving : PHOTO_DRAFT_STATUS.error,
		);
		const capturedPhoto = await capturePhoto();
		if (!capturedPhoto) {
			setIsAnalyzingPhoto(false);
			setIsPhotoSaving(false);
			setDraftStatus(PHOTO_DRAFT_STATUS.saved);
			return;
		}
		const capturedQuality = await assessCapturedPhoto(
			capturedPhoto.blob,
			capturedPhoto.analysisBitmap,
		);
		// A still cannot show motion: stability is the preview reading at the
		// instant the shutter was pressed.
		const withStability = {
			...capturedQuality,
			stability: liveQuality.stability,
		};
		setPhotoQuality(withStability);
		setIsAnalyzingPhoto(false);
		if (!draftId) return;

		try {
			await savePhotoDraft(
				draftId,
				{
					blob: capturedPhoto.blob,
					width: capturedPhoto.width,
					height: capturedPhoto.height,
				},
				withStability,
			);
			setIsPhotoSaving(false);
			setInitialAnnotations([]);
			setDraftStatus(PHOTO_DRAFT_STATUS.saved);
		} catch (saveError) {
			logger.error("Could not save captured photo for this tab", saveError);
			setIsPhotoSaving(false);
			setDraftStatus(PHOTO_DRAFT_STATUS.error);
			toast.error("This photo could not be saved for this tab.", {
				duration: TOAST_DURATION_MS,
			});
		}
	};
	const handleRetake = async () => {
		setPhotoQuality(null);
		setIsAnalyzingPhoto(false);
		setInitialAnnotations([]);
		setIsPhotoSaving(false);
		if (draftId) {
			try {
				await deletePhotoDraft(draftId);
				setDraftStatus(PHOTO_DRAFT_STATUS.saved);
			} catch (deleteError) {
				logger.error("Could not clear this tab's photo data", deleteError);
				setDraftStatus(PHOTO_DRAFT_STATUS.error);
			}
		}
		await retakePhoto();
	};
	const handleContinueToAnnotate = async () => {
		if (draftId) {
			try {
				await setPhotoDraftStage(draftId, PHOTO_DRAFT_STAGE.annotating);
			} catch (stageError) {
				logger.warn("Could not save photo review progress", stageError);
			}
		}
		await navigate({ to: "/annotate" });
	};

	useEffect(() => {
		let ignore = false;
		const id = getOrCreatePhotoSessionId();
		setDraftId(id);
		if (!id) {
			setDraftStatus(PHOTO_DRAFT_STATUS.error);
			setIsRestoring(false);
			return () => {
				ignore = true;
			};
		}

		void loadPhotoDraft(id).then(
			(draft) => {
				if (ignore) return;
				if (draft) {
					setInitialAnnotations(draft.annotations);
					setPhotoQuality(draft.photoQuality ?? null);
					restorePhoto({
						blob: draft.blob,
						width: draft.width,
						height: draft.height,
					});
				}
				setDraftStatus(PHOTO_DRAFT_STATUS.saved);
				setIsRestoring(false);
			},
			(restoreError: unknown) => {
				if (ignore) return;
				logger.error("Could not restore this tab's photo data", restoreError);
				setDraftStatus(PHOTO_DRAFT_STATUS.error);
				setIsRestoring(false);
			},
		);

		return () => {
			ignore = true;
		};
	}, [restorePhoto]);

	useEffect(() => {
		if (!photo) return;

		const url = URL.createObjectURL(photo.blob);
		setPhotoUrl(url);

		return () => URL.revokeObjectURL(url);
	}, [photo]);

	useEffect(() => {
		// Blocking errors stay beside Retry; toasts only supplement live controls.
		if (error && status !== CAMERA_STATUS.error)
			toast.error(error.message, { duration: TOAST_DURATION_MS });
	}, [error, status]);

	return (
		<div
			className={`grid h-dvh grid-rows-[minmax(0,1fr)] ${isCaptured || isRestoring ? "bg-surface" : "bg-primary-light"}`}
		>
			<CaptureMain
				isRestoring={isRestoring}
				camera={camera}
				isLive={isLive}
				isCaptured={isCaptured}
				isReviewingPhoto={isReviewingPhoto}
				liveQuality={liveQuality}
				photoQuality={photoQuality}
				isAnalyzingPhoto={isAnalyzingPhoto}
				liveBorderClass={liveBorderClass}
				photoUrl={photoUrl}
				draftId={draftId}
				initialAnnotations={initialAnnotations}
				isPhotoSaving={isPhotoSaving}
				draftStatus={draftStatus}
				setDraftStatus={setDraftStatus}
				onCapture={handleCapture}
				onRetake={handleRetake}
				onContinueToAnnotate={handleContinueToAnnotate}
			/>
		</div>
	);
};
