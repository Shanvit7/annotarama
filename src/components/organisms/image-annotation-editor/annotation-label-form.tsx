import {
	type PopupProps,
	useAnnotations,
	useAnnotator,
} from "@annotorious/react";
import { ArrowUp, Trash2, X } from "lucide-react";
import {
	type ChangeEvent,
	type FormEvent,
	type KeyboardEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	confirmAnnotationDeletion,
	focusAfterAnnotationDeletion,
} from "@/components/organisms/image-annotation-editor/actions";

export const AnnotationLabelForm = ({
	annotation,
	onCreateBody,
	onUpdateBody,
}: PopupProps) => {
	const annotator = useAnnotator();
	const annotations = useAnnotations();
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const boxNumber =
		annotations.findIndex((item) => item.id === annotation.id) + 1;
	const body = annotation.bodies.find((item) => item.purpose === "commenting");
	const [value, setValue] = useState(body?.value ?? "");
	const [showError, setShowError] = useState(false);
	const errorId = `label-error-${annotation.id}`;
	const handleClose = () => {
		annotator?.setSelected();
		document
			.querySelector<HTMLButtonElement>(
				`[data-annotation-id="${CSS.escape(annotation.id)}"]`,
			)
			?.focus({ preventScroll: true });
	};
	const handleDeleteAnnotation = async () => {
		if (!(await confirmAnnotationDeletion(body?.value?.trim()))) return;
		annotator?.removeAnnotation(annotation.id);
		annotator?.setSelected();
		focusAfterAnnotationDeletion(annotation.id);
	};

	useEffect(() => {
		textareaRef.current?.focus({ preventScroll: true });
	}, []);

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const label = value.trim();
		if (!label) {
			setShowError(true);
			textareaRef.current?.focus();
			return;
		}
		if (body) onUpdateBody(body, { ...body, value: label });
		else onCreateBody({ purpose: "commenting", value: label });
		handleClose();
	};

	const handleLabelChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
		const nextValue = event.currentTarget.value;
		setValue(nextValue);
		if (body) onUpdateBody(body, { ...body, value: nextValue });
		else if (nextValue) {
			onCreateBody({ purpose: "commenting", value: nextValue });
		}
		if (nextValue.trim()) setShowError(false);
	};

	const handleLabelKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === "Escape") {
			event.stopPropagation();
			handleClose();
		}
	};

	return (
		<form
			aria-label="Edit annotation label"
			className="relative w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl bg-surface text-left text-secondary shadow-lg shadow-secondary/20"
			onSubmit={handleSubmit}
		>
			<button
				type="button"
				onClick={handleClose}
				aria-label="Close label editor"
				title="Close"
				className="absolute right-0 top-0 z-10 grid size-11 cursor-pointer place-items-center rounded-full text-neutral-dark transition-colors hover:bg-primary-light hover:text-secondary focus-visible:outline-2 focus-visible:outline-accent [@media(pointer:fine)]:size-9"
			>
				<X aria-hidden="true" className="size-4" />
			</button>
			<div className="flex min-h-11 items-center gap-2 border-b border-border/60 px-3 pr-12 [@media(pointer:fine)]:min-h-9 [@media(pointer:fine)]:px-2 [@media(pointer:fine)]:pr-10">
				<span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-tiny font-semibold tabular-nums text-surface shadow-sm ring-1 ring-surface">
					{boxNumber}
				</span>
			</div>
			<label className="sr-only" htmlFor={`label-${annotation.id}`}>
				Annotation label for box {boxNumber}
			</label>
			<textarea
				ref={textareaRef}
				id={`label-${annotation.id}`}
				name="label"
				rows={4}
				value={value}
				placeholder="Add a label…"
				aria-required="true"
				aria-invalid={showError}
				aria-describedby={showError ? errorId : undefined}
				onChange={handleLabelChange}
				onKeyDown={handleLabelKeyDown}
				className="block w-full resize-none border-0 bg-transparent px-3 py-1 text-base leading-6 text-ink caret-primary placeholder:text-neutral-dark outline-none focus-visible:outline-none [@media(pointer:fine)]:text-sm"
			/>
			{showError && (
				<p
					id={errorId}
					role="alert"
					className="m-0 px-2 py-1 text-sm leading-5 text-error"
				>
					Enter a label before saving.
				</p>
			)}
			<div className="flex items-center justify-between border-t border-border/60 px-1 py-0">
				<button
					type="button"
					onClick={handleDeleteAnnotation}
					aria-label={`Delete annotation${body?.value ? `: ${body.value}` : ""}`}
					className="grid size-11 cursor-pointer place-items-center rounded-full text-error transition-colors hover:bg-error-light focus-visible:outline-2 focus-visible:outline-accent [@media(pointer:fine)]:size-9"
				>
					<Trash2 aria-hidden="true" className="size-4" />
				</button>
				<button
					type="submit"
					aria-label="Save label"
					title="Save label"
					className="group relative grid size-11 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [@media(pointer:fine)]:size-8"
				>
					<span
						aria-hidden="true"
						className="absolute size-6 rounded-full bg-primary shadow-sm transition-colors group-hover:bg-primary-hover"
					/>
					<ArrowUp
						aria-hidden="true"
						className="relative size-3 text-surface"
					/>
				</button>
			</div>
		</form>
	);
};
