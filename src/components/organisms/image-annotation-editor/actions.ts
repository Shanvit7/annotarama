import { AnnotationConfirmation } from "@/components/molecules/annotation-confirmation";

export const confirmAnnotationDeletion = async (label: string | undefined) => {
	if (!label) return true;
	return AnnotationConfirmation.call({
		title: "Delete annotation?",
		description: "This can’t be undone.",
		confirmLabel: "Delete",
	});
};

export const focusAfterAnnotationDeletion = (annotationId: string) => {
	const row = document
		.querySelector<HTMLButtonElement>(
			`[data-annotation-id="${CSS.escape(annotationId)}"]`,
		)
		?.closest("li");
	const target =
		row?.nextElementSibling?.querySelector<HTMLButtonElement>(
			"[data-annotation-id]",
		) ??
		row?.previousElementSibling?.querySelector<HTMLButtonElement>(
			"[data-annotation-id]",
		) ??
		document.querySelector<HTMLHeadingElement>("[data-annotations-heading]");
	requestAnimationFrame(() => target?.focus({ preventScroll: true }));
};
