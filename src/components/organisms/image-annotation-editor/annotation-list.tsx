import type { RectangleGeometry } from "@annotorious/react";
import {
	ShapeType,
	useAnnotations,
	useAnnotator,
	useSelection,
} from "@annotorious/react";
import { ScanSearch, SquareDashedMousePointer, Trash2 } from "lucide-react";
import type { KeyboardEvent } from "react";
import { CollapsiblePanel } from "@/components/molecules/collapsible-panel";
import {
	confirmAnnotationDeletion,
	focusAfterAnnotationDeletion,
} from "@/components/organisms/image-annotation-editor/actions";
import {
	type AnnotationSortOrder,
	getOrderedAnnotations,
} from "@/components/organisms/image-annotation-editor/types";
import { adjustRectangleForKey } from "@/lib/annotations/keyboard";
import type { PhotoDraftStatus } from "@/lib/photo-drafts";

const draftStatusPresentation: Record<
	PhotoDraftStatus,
	{ message: string; className: string }
> = {
	saving: { message: "Saving changes…", className: "text-neutral-dark" },
	saved: {
		message: "Changes saved for this session.",
		className: "text-neutral-dark",
	},
	error: {
		message: "Changes could not be saved on this tab.",
		className: "text-error",
	},
};

export const AnnotationList = ({
	draftStatus,
	sortOrder,
	setSortOrder,
	imageWidth,
	imageHeight,
	canCollapse,
	isCollapsed,
	setIsCollapsed,
}: {
	draftStatus: PhotoDraftStatus;
	sortOrder: AnnotationSortOrder;
	setSortOrder: (order: AnnotationSortOrder) => void;
	imageWidth: number;
	imageHeight: number;
	canCollapse: boolean;
	isCollapsed: boolean;
	setIsCollapsed: (isCollapsed: boolean) => void;
}) => {
	const annotator = useAnnotator();
	const annotations = useAnnotations();
	const { selected } = useSelection();
	const selectedId = selected[0]?.annotation.id;
	const orderedAnnotations = getOrderedAnnotations(annotations, sortOrder);
	const handleSortChange = (order: AnnotationSortOrder) => () =>
		setSortOrder(order);

	return (
		<section
			aria-label="Annotations"
			className={`order-1 flex min-h-12 flex-none flex-col overflow-hidden bg-surface text-left transition-[max-height] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none lg:h-auto lg:max-h-none lg:flex-[1_1_0%] lg:order-2 [@media(max-height:34rem)_and_(min-width:40rem)]:order-2 [@media(max-height:34rem)_and_(min-width:40rem)]:h-auto [@media(max-height:34rem)_and_(min-width:40rem)]:min-h-48 [@media(max-height:34rem)_and_(min-width:40rem)]:max-h-none [@media(max-height:34rem)_and_(min-width:40rem)]:flex-none ${isCollapsed ? "h-12" : "max-h-[min(32dvh,calc(100dvh-18rem))]"}`}
		>
			<CollapsiblePanel
				open={!isCollapsed}
				collapsible={canCollapse}
				onOpenChange={(open) => setIsCollapsed(!open)}
				headingProps={{
					"data-annotations-heading": true,
					tabIndex: -1,
				}}
				rowClassName="flex-1"
				contentClassName="flex h-full min-h-0 flex-col"
				label={
					<>
						<span className="sr-only">
							{isCollapsed ? "Expand" : "Collapse"} annotations
						</span>
						<ScanSearch
							aria-hidden="true"
							className="size-4 shrink-0 text-primary"
						/>
						<span>Annotations</span>
						<output
							aria-label={`${annotations.length} ${annotations.length === 1 ? "annotation" : "annotations"}`}
							className="rounded bg-primary-light px-2 py-0.5 text-xs font-semibold tabular-nums text-primary"
						>
							{annotations.length > 999 ? "+999" : annotations.length}
						</output>
					</>
				}
				actions={
					<fieldset className="relative m-0 inline-grid shrink-0 grid-cols-2 rounded-md border-0 bg-surface-muted p-0.5">
						<legend className="sr-only">Annotation order</legend>
						<span
							aria-hidden="true"
							className={`absolute inset-y-0.5 left-0.5 w-[calc(50%_-_0.125rem)] rounded bg-surface shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none ${sortOrder === "oldest" ? "translate-x-full" : "translate-x-0"}`}
						/>
						{(["newest", "oldest"] as const).map((order) => (
							<button
								key={order}
								type="button"
								aria-pressed={sortOrder === order}
								onClick={handleSortChange(order)}
								className={`relative min-h-9 cursor-pointer rounded px-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${sortOrder === order ? "text-primary" : "text-neutral-dark hover:text-secondary"}`}
							>
								{order === "newest" ? "Newest" : "Oldest"}
							</button>
						))}
					</fieldset>
				}
			>
				<p
					aria-live="polite"
					className={`m-0 px-4 pb-3 text-sm leading-5 ${draftStatusPresentation[draftStatus].className}`}
				>
					{draftStatusPresentation[draftStatus].message}
				</p>
				{annotations.length === 0 ? (
					<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-y-auto px-6 py-6 text-center">
						<SquareDashedMousePointer
							aria-hidden="true"
							className="size-6 text-neutral-dark"
						/>
						<p className="m-0 text-sm font-medium text-secondary">
							No annotations yet
						</p>
						<p className="m-0 max-w-52 text-sm leading-5 text-neutral-dark">
							Drag on the photo to draw a box, then add a label.
						</p>
					</div>
				) : (
					<>
						<p id="annotation-keyboard-help" className="sr-only">
							Focus an annotation row. Arrow keys move its box 10 pixels; Alt
							plus an arrow moves it 1 pixel. Shift plus an arrow resizes it.
							Enter edits its label. Delete removes it.
						</p>
						<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto overscroll-contain px-2 pb-2">
							{orderedAnnotations.map(({ annotation, number }) => {
								const label = annotation.bodies
									.find((body) => body.purpose === "commenting")
									?.value?.trim();

								const handleSelectAnnotation = () =>
									annotator?.setSelected(annotation.id);
								const handleDeleteAnnotation = async () => {
									if (!(await confirmAnnotationDeletion(label))) return;
									annotator?.removeAnnotation(annotation.id);
									focusAfterAnnotationDeletion(annotation.id);
								};
								const handleRowKeyDown = (
									event: KeyboardEvent<HTMLButtonElement>,
								) => {
									if (event.key === "Delete") {
										event.preventDefault();
										if (!event.repeat) void handleDeleteAnnotation();
										return;
									}

									if (!event.key.startsWith("Arrow")) return;
									event.preventDefault();
									const selector = annotation.target.selector;
									if (selector.type !== ShapeType.RECTANGLE) return;

									const geometry = adjustRectangleForKey(
										selector.geometry as RectangleGeometry,
										event.key as
											| "ArrowDown"
											| "ArrowLeft"
											| "ArrowRight"
											| "ArrowUp",
										imageWidth,
										imageHeight,
										event.shiftKey,
										event.altKey,
									);
									annotator?.updateAnnotation({
										...annotation,
										target: {
											...annotation.target,
											selector: { ...selector, geometry },
										},
									});
								};

								return (
									<li
										key={annotation.id}
										className={`group flex min-w-0 items-center rounded-lg px-1.5 py-1 ${selectedId === annotation.id ? "bg-primary-light" : "hover:bg-surface-muted"}`}
									>
										<button
											type="button"
											onClick={handleSelectAnnotation}
											aria-label={`Edit label for annotation ${number}${label ? `: ${label}` : ""}`}
											aria-describedby="annotation-keyboard-help"
											aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Delete Enter"
											onKeyDown={handleRowKeyDown}
											data-annotation-id={annotation.id}
											aria-pressed={selectedId === annotation.id}
											title={label || "Add a label"}
											className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm text-secondary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent [@media(pointer:fine)]:min-h-9"
										>
											<span className="grid size-5 shrink-0 place-items-center rounded bg-primary-light text-tiny font-medium tabular-nums text-primary">
												{number}
											</span>
											<span
												className={`truncate ${label ? "font-medium" : "text-neutral-dark"}`}
											>
												{label || "Add a label…"}
											</span>
										</button>
										<button
											type="button"
											onClick={handleDeleteAnnotation}
											aria-label={`Delete annotation ${number}${label ? `: ${label}` : ""}`}
											className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md text-neutral-dark transition-colors hover:text-error focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent [@media(pointer:fine)]:size-9"
										>
											<Trash2 aria-hidden="true" className="size-3.5" />
										</button>
									</li>
								);
							})}
						</ul>
					</>
				)}
			</CollapsiblePanel>
		</section>
	);
};
