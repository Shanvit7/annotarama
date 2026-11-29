import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const usePhotoZoom = (imageWidth: number, imageHeight: number) => {
	const [zoom, setZoom] = useState(1);
	const [isPinching, setIsPinching] = useState(false);
	const [fitWidth, setFitWidth] = useState<number | null>(null);
	const photoScrollerRef = useRef<HTMLDivElement>(null);
	const zoomRef = useRef(zoom);
	const preservePinchPositionRef = useRef(false);

	useLayoutEffect(() => {
		zoomRef.current = zoom;
	}, [zoom]);

	useLayoutEffect(() => {
		const frame = photoScrollerRef.current?.parentElement;
		if (!frame) return;

		const observer = new ResizeObserver(([entry]) => {
			setFitWidth(
				Math.min(
					entry.contentRect.width,
					(entry.contentRect.height * imageWidth) / imageHeight,
				),
			);
		});
		observer.observe(frame);
		return () => observer.disconnect();
	}, [imageWidth, imageHeight]);

	useLayoutEffect(() => {
		const scroller = photoScrollerRef.current;
		const photo = scroller?.firstElementChild;
		if (!scroller || !photo || fitWidth === null) return;
		if (preservePinchPositionRef.current) return;
		const bounds = photo.getBoundingClientRect();
		const scaledWidth = fitWidth * zoom;
		const scaledHeight = (scaledWidth * imageHeight) / imageWidth;
		scroller.scrollLeft =
			scaledWidth > scroller.clientWidth
				? (bounds.width - scroller.clientWidth) / 2
				: 0;
		scroller.scrollTop =
			scaledHeight > scroller.clientHeight
				? (bounds.height - scroller.clientHeight) / 2
				: 0;
	}, [fitWidth, imageHeight, imageWidth, zoom]);

	useEffect(() => {
		const scroller = photoScrollerRef.current;
		if (!scroller) return;

		let pinch: {
			distance: number;
			zoom: number;
			imageX: number;
			imageY: number;
		} | null = null;
		let frame = 0;
		const getCenter = (touches: TouchList) => ({
			x: (touches[0].clientX + touches[1].clientX) / 2,
			y: (touches[0].clientY + touches[1].clientY) / 2,
		});
		const getDistance = (touches: TouchList) =>
			Math.hypot(
				touches[0].clientX - touches[1].clientX,
				touches[0].clientY - touches[1].clientY,
			);
		const onTouchStart = (event: TouchEvent) => {
			if (event.touches.length < 2 || fitWidth === null) return;
			setIsPinching(true);
			const photo = scroller.firstElementChild;
			if (!photo) return;
			const center = getCenter(event.touches);
			const bounds = photo.getBoundingClientRect();
			pinch = {
				distance: getDistance(event.touches),
				zoom: zoomRef.current,
				imageX: Math.max(
					0,
					Math.min(1, (center.x - bounds.left) / bounds.width),
				),
				imageY: Math.max(
					0,
					Math.min(1, (center.y - bounds.top) / bounds.height),
				),
			};
		};
		const onTouchMove = (event: TouchEvent) => {
			if (!pinch || event.touches.length < 2 || fitWidth === null) return;
			event.preventDefault();
			const pinchState = pinch;
			const nextZoom = Math.max(
				0.25,
				Math.min(
					4,
					pinchState.zoom * (getDistance(event.touches) / pinchState.distance),
				),
			);
			const center = getCenter(event.touches);
			const bounds = scroller.getBoundingClientRect();
			setZoom(nextZoom);
			zoomRef.current = nextZoom;
			preservePinchPositionRef.current = true;
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const width = fitWidth * nextZoom;
				const height = (width * imageHeight) / imageWidth;
				const offsetX = Math.max(0, (scroller.clientWidth - width) / 2);
				const offsetY = Math.max(0, (scroller.clientHeight - height) / 2);
				scroller.scrollLeft = Math.max(
					0,
					pinchState.imageX * width + offsetX - (center.x - bounds.left),
				);
				scroller.scrollTop = Math.max(
					0,
					pinchState.imageY * height + offsetY - (center.y - bounds.top),
				);
				preservePinchPositionRef.current = false;
			});
		};
		const onTouchEnd = (event: TouchEvent) => {
			if (event.touches.length < 2) {
				pinch = null;
				setIsPinching(false);
			}
		};

		scroller.addEventListener("touchstart", onTouchStart, { passive: true });
		scroller.addEventListener("touchmove", onTouchMove, { passive: false });
		scroller.addEventListener("touchend", onTouchEnd, { passive: true });
		scroller.addEventListener("touchcancel", onTouchEnd, { passive: true });
		return () => {
			cancelAnimationFrame(frame);
			scroller.removeEventListener("touchstart", onTouchStart);
			scroller.removeEventListener("touchmove", onTouchMove);
			scroller.removeEventListener("touchend", onTouchEnd);
			scroller.removeEventListener("touchcancel", onTouchEnd);
		};
	}, [fitWidth, imageHeight, imageWidth]);

	return {
		photoScrollerRef,
		photoWidth:
			fitWidth === null
				? `min(100cqw, ${(imageWidth / imageHeight) * 100}cqh)`
				: fitWidth * zoom,
		zoom,
		setZoom,
		isPinching,
	};
};
