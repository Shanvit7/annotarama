import { Minus, Plus } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";

type PhotoZoomControlsProps = {
	imageWidth: number;
	imageHeight: number;
	zoom: number;
	setZoom: Dispatch<SetStateAction<number>>;
};

const ZOOM_STEP = 0.25;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;

export const PhotoZoomControls = ({
	imageWidth,
	imageHeight,
	zoom,
	setZoom,
}: PhotoZoomControlsProps) => {
	const handleZoomOut = () =>
		setZoom((current) => Math.max(ZOOM_MIN, current - ZOOM_STEP));
	const handleZoomReset = () => setZoom(1);
	const handleZoomIn = () =>
		setZoom((current) => Math.min(ZOOM_MAX, current + ZOOM_STEP));

	return (
		<div className="flex min-h-11 items-center justify-between gap-2 border-t border-border/60 bg-surface px-3 text-xs tabular-nums text-neutral-dark sm:px-4">
			<span className="shrink-0">
				{imageWidth} × {imageHeight}
			</span>
			<fieldset className="m-0 inline-flex shrink-0 items-center gap-1 border-0 p-0">
				<legend className="sr-only">Photo zoom</legend>
				<button
					type="button"
					aria-label="Zoom out"
					disabled={zoom <= ZOOM_MIN}
					onClick={handleZoomOut}
					className="inline-flex size-11 items-center justify-center rounded-md text-neutral-dark hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
				>
					<Minus aria-hidden="true" className="size-4" />
				</button>
				<span className="min-w-8 text-center">{Math.round(zoom * 100)}%</span>
				<button
					type="button"
					aria-label="Fit photo to view"
					onClick={handleZoomReset}
					className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-xs font-medium text-neutral-dark hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
				>
					Fit
				</button>
				<button
					type="button"
					aria-label="Zoom in"
					disabled={zoom >= ZOOM_MAX}
					onClick={handleZoomIn}
					className="inline-flex size-11 items-center justify-center rounded-md text-neutral-dark hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
				>
					<Plus aria-hidden="true" className="size-4" />
				</button>
			</fieldset>
		</div>
	);
};
