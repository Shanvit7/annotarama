import {
	Annotorious,
	ImageAnnotationPopup,
	ImageAnnotator,
} from "@annotorious/react";
import "@annotorious/react/annotorious-react.css";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CollapsiblePanel } from "@/components/molecules/collapsible-panel";
import { PhotoZoomControls } from "@/components/molecules/photo-zoom-controls";
import { AnnotationDraftSync } from "@/components/organisms/image-annotation-editor/annotation-draft-sync";
import { AnnotationLabelForm } from "@/components/organisms/image-annotation-editor/annotation-label-form";
import { AnnotationList } from "@/components/organisms/image-annotation-editor/annotation-list";
import { AnnotationNumberMarkers } from "@/components/organisms/image-annotation-editor/annotation-number-markers";
import { TouchAnnotationDrag } from "@/components/organisms/image-annotation-editor/touch-annotation-drag";
import type {
	AnnotationSortOrder,
	ImageAnnotationEditorProps,
} from "@/components/organisms/image-annotation-editor/types";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePhotoZoom } from "@/hooks/use-photo-zoom";

const ImageAnnotationEditor = ({
	imageUrl,
	imageWidth,
	imageHeight,
	draftId,
	initialAnnotations,
	draftStatus,
	setDraftStatus,
	photoDetails,
}: ImageAnnotationEditorProps) => {
	const [annotationSortOrder, setAnnotationSortOrder] =
		useState<AnnotationSortOrder>("newest");
	const [annotationsCollapsedState, setAnnotationsCollapsed] = useState(false);
	const isSideBySide = useMediaQuery(
		"(min-width: 64rem), (min-width: 40rem) and (max-height: 34rem)",
	);
	const annotationsCollapsed = !isSideBySide && annotationsCollapsedState;
	const { photoScrollerRef, photoWidth, zoom, setZoom, isPinching } =
		usePhotoZoom(imageWidth, imageHeight);
	const workspaceClassName = [
		"grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden [contain:paint]",
		"lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[minmax(0,1fr)]",
		"[@media(max-height:34rem)_and_(min-width:40rem)]:grid-cols-[minmax(0,1fr)_17rem] [@media(max-height:34rem)_and_(min-width:40rem)]:grid-rows-[minmax(0,1fr)]",
	].join(" ");

	return (
		<Annotorious>
			<TouchAnnotationDrag
				scrollerRef={photoScrollerRef}
				imageWidth={imageWidth}
				imageHeight={imageHeight}
			/>
			<div className={workspaceClassName}>
				<section
					aria-label="Photo canvas"
					className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] bg-surface-muted"
				>
					<div className="relative z-10 flex min-h-11 items-center justify-end border-b border-border/60 bg-surface px-3 py-2 sm:px-4">
						<p className="m-0 min-w-0 flex-1 whitespace-normal text-left text-sm leading-5 text-neutral-dark lg:text-right">
							<span className="inline lg:hidden">
								Drag to draw · Tap a box to edit
							</span>
							<span className="hidden lg:inline">
								<span className="font-medium text-primary">
									Zoom in, then scroll
								</span>{" "}
								to pan · <span className="font-medium text-primary">Click</span>{" "}
								a box to move or resize ·{" "}
								<span className="font-medium text-primary">Drag</span> empty
								space to draw
							</span>
						</p>
						<details className="relative z-20 shrink-0 lg:hidden [&_summary::-webkit-details-marker]:hidden">
							<summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-md font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
								Help
							</summary>
							<p className="absolute right-0 top-full m-0 w-64 rounded-lg border border-border bg-surface p-3 text-left text-sm leading-5 text-neutral-dark shadow-md">
								Pinch to zoom. Drag empty space to draw. Tap a box to select it,
								then drag a handle to resize. Drag a box to move it.
							</p>
						</details>
					</div>
					<div className="min-h-0 min-w-0 p-3 sm:p-6 [@media(max-height:34rem)_and_(min-width:40rem)]:p-3">
						<div
							ref={photoScrollerRef}
							className={`flex size-full min-h-0 min-w-0 ${zoom > 1 ? "overflow-auto" : "overflow-hidden"} [container-type:size]`}
						>
							<div
								className="relative m-auto shrink-0 shadow-sm"
								style={{
									width: photoWidth,
									aspectRatio: `${imageWidth} / ${imageHeight}`,
								}}
							>
								<ImageAnnotator
									containerClassName="relative size-full [&_.a9s-inner]:fill-primary/5! [&_.a9s-inner]:stroke-primary! [&_.a9s-outer]:hidden! [&_.a9s-inner]:[stroke-width:1px]! [&_.a9s-handle-dot]:stroke-primary! [&_.a9s-annotationlayer.hover]:cursor-move!"
									drawingEnabled={!isPinching}
									drawingMode="drag"
									tool="rectangle"
								>
									<img
										src={imageUrl}
										width={imageWidth}
										height={imageHeight}
										alt="Captured scene. Draw boxes to mark areas needing attention."
										className="block size-full"
									/>
								</ImageAnnotator>
								<AnnotationNumberMarkers
									imageWidth={imageWidth}
									imageHeight={imageHeight}
									sortOrder={annotationSortOrder}
								/>
							</div>
						</div>
					</div>
					<PhotoZoomControls
						imageWidth={imageWidth}
						imageHeight={imageHeight}
						zoom={zoom}
						setZoom={setZoom}
					/>
				</section>
				<aside
					aria-label="Photo inspector"
					className="flex max-h-[50dvh] min-h-0 min-w-0 flex-col overflow-y-auto border-t border-border/60 bg-surface text-left lg:max-h-none lg:overflow-hidden lg:border-l lg:border-t-0 [@media(max-height:34rem)_and_(min-width:40rem)]:max-h-none [@media(max-height:34rem)_and_(min-width:40rem)]:border-l [@media(max-height:34rem)_and_(min-width:40rem)]:border-t-0 [@media(max-height:34rem)_and_(min-width:40rem)]:overflow-y-auto"
				>
					<div
						id="photo-inspector-content"
						className="flex min-h-0 flex-none flex-col overflow-visible lg:flex-1 lg:overflow-hidden [@media(max-height:34rem)_and_(min-width:40rem)]:flex-none [@media(max-height:34rem)_and_(min-width:40rem)]:overflow-visible"
					>
						<div className="order-2 shrink-0 border-b border-border/60 lg:order-1 [@media(max-height:34rem)_and_(min-width:40rem)]:order-1">
							<CollapsiblePanel
								label="Photo details"
								defaultOpen={isSideBySide}
							>
								{photoDetails}
							</CollapsiblePanel>
						</div>
						<AnnotationList
							draftStatus={draftStatus}
							sortOrder={annotationSortOrder}
							setSortOrder={setAnnotationSortOrder}
							imageWidth={imageWidth}
							imageHeight={imageHeight}
							canCollapse={!isSideBySide}
							isCollapsed={annotationsCollapsed}
							setIsCollapsed={setAnnotationsCollapsed}
						/>
					</div>
				</aside>
			</div>
			{draftId && (
				<AnnotationDraftSync
					draftId={draftId}
					initialAnnotations={initialAnnotations}
					setDraftStatus={setDraftStatus}
				/>
			)}
			{typeof document !== "undefined" &&
				createPortal(
					<ImageAnnotationPopup
						arrow
						arrowProps={{
							className: "fill-surface",
							tipRadius: 3,
							strokeWidth: 0,
						}}
						popup={(props) => (
							<AnnotationLabelForm key={props.annotation.id} {...props} />
						)}
					/>,
					document.body,
				)}
		</Annotorious>
	);
};

export default ImageAnnotationEditor;
