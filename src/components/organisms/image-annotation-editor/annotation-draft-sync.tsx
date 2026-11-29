import type { Annotator, ImageAnnotation } from "@annotorious/react";
import { useAnnotator } from "@annotorious/react";
import { useEffect, useRef } from "react";
import { hasAnnotationText } from "@/lib/annotations/text";
import { logger } from "@/lib/logger";
import {
	PHOTO_DRAFT_STATUS,
	type PhotoDraftStatus,
	savePhotoAnnotations,
} from "@/lib/photo-drafts";

export const AnnotationDraftSync = ({
	draftId,
	initialAnnotations,
	setDraftStatus,
}: {
	draftId: string;
	initialAnnotations: ImageAnnotation[];
	setDraftStatus: (status: PhotoDraftStatus) => void;
}) => {
	const annotator = useAnnotator<Annotator<ImageAnnotation, ImageAnnotation>>();
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		if (!annotator) return;
		annotator.setAnnotations(initialAnnotations, true);
		let hasText = hasAnnotationText(annotator.getAnnotations());
		let isReloading = false;
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!hasText || isReloading) return;
			event.preventDefault();
			event.returnValue = "";
		};
		const handleReloadShortcut = (event: KeyboardEvent) => {
			const isReloadKey =
				event.key === "F5" ||
				((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "r");
			if (isReloadKey) isReloading = true;
		};
		const updateBeforeUnloadGuard = () => {
			const nextHasText = hasAnnotationText(annotator.getAnnotations());
			if (nextHasText === hasText) return;
			hasText = nextHasText;
			if (hasText) window.addEventListener("beforeunload", handleBeforeUnload);
			else window.removeEventListener("beforeunload", handleBeforeUnload);
		};
		if (hasText) window.addEventListener("beforeunload", handleBeforeUnload);
		window.addEventListener("keydown", handleReloadShortcut);

		const save = () => {
			if (timer.current) clearTimeout(timer.current);
			timer.current = null;
			void savePhotoAnnotations(draftId, annotator.getAnnotations())
				.then(() => setDraftStatus(PHOTO_DRAFT_STATUS.saved))
				.catch((error: unknown) => {
					logger.error("Could not save photo annotations", error);
					setDraftStatus(PHOTO_DRAFT_STATUS.error);
				});
		};
		const scheduleSave = () => {
			updateBeforeUnloadGuard();
			if (timer.current) clearTimeout(timer.current);
			setDraftStatus(PHOTO_DRAFT_STATUS.saving);
			timer.current = setTimeout(save, 250);
		};

		annotator.on("createAnnotation", scheduleSave);
		annotator.on("updateAnnotation", scheduleSave);
		annotator.on("deleteAnnotation", scheduleSave);
		window.addEventListener("pagehide", save);

		return () => {
			if (timer.current) clearTimeout(timer.current);
			annotator.off("createAnnotation", scheduleSave);
			annotator.off("updateAnnotation", scheduleSave);
			annotator.off("deleteAnnotation", scheduleSave);
			window.removeEventListener("pagehide", save);
			window.removeEventListener("beforeunload", handleBeforeUnload);
			window.removeEventListener("keydown", handleReloadShortcut);
		};
	}, [annotator, draftId, initialAnnotations, setDraftStatus]);

	return null;
};
