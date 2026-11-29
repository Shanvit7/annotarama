import type { ImageAnnotation } from "@annotorious/react";

export const hasAnnotationText = (annotations: ImageAnnotation[] | undefined) =>
	(annotations ?? []).some((annotation) =>
		annotation.bodies.some(
			(body) =>
				body.purpose === "commenting" &&
				typeof body.value === "string" &&
				body.value.trim() !== "",
		),
	);
