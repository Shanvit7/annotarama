import type { ImageAnnotation } from "@annotorious/react";
import type { ReactNode } from "react";
import type { PhotoDraftStatus } from "@/lib/photo-drafts";

export type AnnotationSortOrder = "newest" | "oldest";

export type ImageAnnotationEditorProps = {
	imageUrl: string;
	imageWidth: number;
	imageHeight: number;
	draftId: string | null;
	initialAnnotations: ImageAnnotation[];
	draftStatus: PhotoDraftStatus;
	setDraftStatus: (status: PhotoDraftStatus) => void;
	photoDetails: ReactNode;
};

export const getOrderedAnnotations = (
	annotations: ImageAnnotation[],
	sortOrder: AnnotationSortOrder,
) => {
	const numberedAnnotations = annotations.map((annotation, index) => ({
		annotation,
		number: index + 1,
	}));
	return sortOrder === "newest"
		? numberedAnnotations.reverse()
		: numberedAnnotations;
};
