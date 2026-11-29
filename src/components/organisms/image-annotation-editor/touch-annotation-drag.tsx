import type {
	Annotator,
	ImageAnnotation,
	Rectangle,
	RectangleGeometry,
} from "@annotorious/react";
import { ShapeType, useAnnotator } from "@annotorious/react";
import { type RefObject, useEffect } from "react";

export const TouchAnnotationDrag = ({
	scrollerRef,
	imageWidth,
	imageHeight,
}: {
	scrollerRef: RefObject<HTMLDivElement | null>;
	imageWidth: number;
	imageHeight: number;
}) => {
	const annotator = useAnnotator<Annotator<ImageAnnotation, ImageAnnotation>>();

	useEffect(() => {
		const scroller = scrollerRef.current;
		if (!scroller || !annotator) return;

		let drag: {
			pointerId: number;
			annotationId: string;
			annotation: ImageAnnotation;
			selector: Rectangle;
			geometry: RectangleGeometry;
			startX: number;
			startY: number;
			imageBounds: DOMRect;
			moved: boolean;
		} | null = null;

		const onPointerDown = (event: PointerEvent) => {
			if (event.pointerType !== "touch") return;
			if (drag) {
				if (drag.pointerId !== event.pointerId) {
					scroller.releasePointerCapture(drag.pointerId);
					drag = null;
					event.preventDefault();
					event.stopPropagation();
				}
				return;
			}

			const target = event.target;
			if (!(target instanceof Element)) return;
			const shape = target.closest<SVGGElement>(".a9s-annotation[data-id]");
			const annotationId = shape?.dataset.id;
			const annotation = annotationId
				? annotator.getAnnotationById(annotationId)
				: undefined;
			const selector = annotation?.target.selector;
			if (
				!annotationId ||
				!annotation ||
				selector?.type !== ShapeType.RECTANGLE
			)
				return;

			const image = scroller.querySelector("img");
			if (!image) return;
			const geometry = selector.geometry as RectangleGeometry;
			event.preventDefault();
			event.stopPropagation();
			annotator.setSelected();
			drag = {
				pointerId: event.pointerId,
				annotationId,
				annotation,
				selector: selector as Rectangle,
				geometry,
				startX: event.clientX,
				startY: event.clientY,
				imageBounds: image.getBoundingClientRect(),
				moved: false,
			};
			scroller.setPointerCapture(event.pointerId);
		};

		const onPointerMove = (event: PointerEvent) => {
			if (!drag || drag.pointerId !== event.pointerId) return;
			event.preventDefault();
			event.stopPropagation();
			const deltaX = event.clientX - drag.startX;
			const deltaY = event.clientY - drag.startY;
			if (!drag.moved && Math.hypot(deltaX, deltaY) < 4) return;
			drag.moved = true;

			const { geometry, imageBounds } = drag;
			const x = Math.max(
				0,
				Math.min(
					imageWidth - geometry.w,
					geometry.x + (deltaX * imageWidth) / imageBounds.width,
				),
			);
			const y = Math.max(
				0,
				Math.min(
					imageHeight - geometry.h,
					geometry.y + (deltaY * imageHeight) / imageBounds.height,
				),
			);
			const nextGeometry: RectangleGeometry = {
				...geometry,
				x,
				y,
				bounds: {
					minX: x,
					minY: y,
					maxX: x + geometry.w,
					maxY: y + geometry.h,
				},
			};
			annotator.updateAnnotation({
				...drag.annotation,
				target: {
					...drag.annotation.target,
					selector: { ...drag.selector, geometry: nextGeometry },
				},
			});
		};

		const onPointerUp = (event: PointerEvent) => {
			if (!drag || drag.pointerId !== event.pointerId) return;
			event.preventDefault();
			event.stopPropagation();
			if (!drag.moved) annotator.setSelected(drag.annotationId);
			drag = null;
		};

		const onPointerCancel = (event: PointerEvent) => {
			if (drag?.pointerId === event.pointerId) drag = null;
		};

		scroller.addEventListener("pointerdown", onPointerDown, true);
		scroller.addEventListener("pointermove", onPointerMove, true);
		scroller.addEventListener("pointerup", onPointerUp, true);
		scroller.addEventListener("pointercancel", onPointerCancel, true);
		return () => {
			scroller.removeEventListener("pointerdown", onPointerDown, true);
			scroller.removeEventListener("pointermove", onPointerMove, true);
			scroller.removeEventListener("pointerup", onPointerUp, true);
			scroller.removeEventListener("pointercancel", onPointerCancel, true);
		};
	}, [annotator, imageHeight, imageWidth, scrollerRef]);

	return null;
};
