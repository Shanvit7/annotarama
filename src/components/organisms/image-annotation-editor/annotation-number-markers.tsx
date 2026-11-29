import { useAnnotations } from "@annotorious/react";
import type { AnnotationSortOrder } from "@/components/organisms/image-annotation-editor/types";
import { getOrderedAnnotations } from "@/components/organisms/image-annotation-editor/types";

type AnnotationNumberMarkersProps = { imageWidth: number; imageHeight: number };

export const AnnotationNumberMarkers = ({
	imageWidth,
	imageHeight,
	sortOrder,
}: AnnotationNumberMarkersProps & { sortOrder: AnnotationSortOrder }) => {
	const annotations = useAnnotations();
	const orderedAnnotations = getOrderedAnnotations(annotations, sortOrder);

	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0">
			{orderedAnnotations.map(({ annotation, number }) => {
				const { minX, minY } = annotation.target.selector.geometry.bounds;

				return (
					<span
						key={annotation.id}
						data-annotation-number={number}
						style={{
							left: `${(minX / imageWidth) * 100}%`,
							top: `${(minY / imageHeight) * 100}%`,
						}}
						className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary text-tiny font-semibold tabular-nums text-surface shadow-sm ring-1 ring-surface"
					>
						{number}
					</span>
				);
			})}
		</div>
	);
};
