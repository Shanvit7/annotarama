import type { ImageAnnotation } from "@annotorious/react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "@yusufceng1z/ding-react";
import { useEffect, useState } from "react";
import { ArrowButton } from "@/components/atoms/arrow-button";
import { AnnotationConfirmation } from "@/components/molecules/annotation-confirmation";
import { PhotoDraftCleanup } from "@/components/molecules/photo-draft-cleanup";
import { PhotoRestorePlaceholder } from "@/components/organisms/camera-capture/photo-restore-placeholder";
import { CapturedPhotoSummary } from "@/components/organisms/camera-live-quality";
import { ImageAnnotationEditor } from "@/components/organisms/image-annotation-editor";
import { TOAST_DURATION_MS } from "@/lib/constants";
import { logger } from "@/lib/logger";
import {
	deletePhotoDraft,
	getOrCreatePhotoSessionId,
	loadPhotoDraft,
	PHOTO_DRAFT_STATUS,
	type PhotoDraftStatus,
} from "@/lib/photo-drafts";
import { seoHead } from "@/lib/seo";

const formatFileSize = (bytes: number) => {
	if (bytes < 1_000) return `${bytes} B`;
	const isMegabytes = bytes >= 1_000_000;
	const unitSize = isMegabytes ? 1_000_000 : 1_000;
	const unit = isMegabytes ? "MB" : "KB";
	return `${(bytes / unitSize).toFixed(1)} ${unit}`;
};

const hasAnnotationText = (annotations: ImageAnnotation[] | undefined) =>
	(annotations ?? []).some((annotation) =>
		annotation.bodies.some(
			(body) =>
				body.purpose === "commenting" &&
				typeof body.value === "string" &&
				body.value.trim() !== "",
		),
	);

const AnnotatePage = () => {
	const navigate = useNavigate();
	const [draftId, setDraftId] = useState<string | null>(null);
	const [draft, setDraft] = useState<Awaited<
		ReturnType<typeof loadPhotoDraft>
	> | null>();
	const [photoUrl, setPhotoUrl] = useState<string | null>(null);
	const [draftStatus, setDraftStatus] = useState<PhotoDraftStatus>(
		PHOTO_DRAFT_STATUS.saved,
	);
	const [isLoading, setIsLoading] = useState(true);

	useEffect(() => {
		let ignore = false;
		const id = getOrCreatePhotoSessionId();
		setDraftId(id);
		if (!id) {
			setIsLoading(false);
			setDraftStatus(PHOTO_DRAFT_STATUS.error);
			return () => {
				ignore = true;
			};
		}

		void loadPhotoDraft(id).then(
			(loadedDraft) => {
				if (ignore) return;
				if (!loadedDraft) {
					void navigate({ to: "/capture", replace: true });
					return;
				}
				setDraft(loadedDraft);
				setIsLoading(false);
			},
			(error: unknown) => {
				if (ignore) return;
				logger.error("Could not load this tab's photo for annotation", error);
				setDraftStatus(PHOTO_DRAFT_STATUS.error);
				setIsLoading(false);
			},
		);

		return () => {
			ignore = true;
		};
	}, [navigate]);

	useEffect(() => {
		if (!draft) return;
		const url = URL.createObjectURL(draft.blob);
		setPhotoUrl(url);
		return () => URL.revokeObjectURL(url);
	}, [draft]);

	const handleBackToCapture = async () => {
		try {
			const latest = draftId ? await loadPhotoDraft(draftId) : draft;
			if (hasAnnotationText(latest?.annotations)) {
				const confirmed = await AnnotationConfirmation.call({
					title: "Discard annotations?",
					description:
						"The text you added to your annotations will be lost. This can’t be undone.",
					confirmLabel: "Discard",
				});
				if (!confirmed) return;
			}

			if (draftId) await deletePhotoDraft(draftId);
			await navigate({ to: "/capture" });
		} catch (error) {
			logger.error("Could not discard this tab's photo data", error);
			toast.error("Could not discard this photo. Try again.", {
				duration: TOAST_DURATION_MS,
			});
		}
	};

	const photoDetails = draft ? (
		<CapturedPhotoSummary
			quality={draft.qualityAtCapture}
			width={draft.width}
			height={draft.height}
			fileSize={formatFileSize(draft.blob.size)}
			bytes={draft.blob.size}
		/>
	) : null;

	return (
		<div className="flex h-dvh min-h-0 flex-col bg-surface">
			<PhotoDraftCleanup />
			<header className="flex h-14 shrink-0 items-center border-b border-border/60 px-4">
				<ArrowButton
					text="Back to capture"
					onClick={() => void handleBackToCapture()}
					disabled={isLoading}
					aria-label="Back to capture; discard photo and annotations"
					title="Discard this photo and its annotations"
				/>
				<h1 className="sr-only">Photo annotations</h1>
			</header>
			<main className="flex min-h-0 flex-1 flex-col">
				{isLoading ||
				(!draft && draftStatus !== PHOTO_DRAFT_STATUS.error) ||
				(draft && !photoUrl) ? (
					<PhotoRestorePlaceholder />
				) : draft && photoUrl ? (
					<ImageAnnotationEditor
						imageUrl={photoUrl}
						imageWidth={draft.width}
						imageHeight={draft.height}
						draftId={draftId}
						initialAnnotations={draft.annotations}
						draftStatus={draftStatus}
						setDraftStatus={setDraftStatus}
						photoDetails={photoDetails}
					/>
				) : (
					<section className="m-auto max-w-md p-6 text-center">
						<h2 className="text-lg font-semibold text-secondary">
							{draftStatus === PHOTO_DRAFT_STATUS.error
								? "Photo could not be loaded"
								: "No photo to annotate yet"}
						</h2>
						<p className="mt-2 text-sm text-neutral-dark">
							Capture a photo first. It will be ready here to annotate.
						</p>
						<Link
							to="/capture"
							className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-5 font-semibold text-surface hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
						>
							Capture a photo
						</Link>
					</section>
				)}
			</main>
		</div>
	);
};

export const Route = createFileRoute("/annotate")({
	head: () =>
		seoHead({
			title: "Annotate a photo — Annotarama",
			description: "Label the details on your captured photo.",
			path: "/annotate",
			noindex: true,
		}),
	component: AnnotatePage,
});
