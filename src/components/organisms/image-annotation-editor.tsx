import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import type { ImageAnnotationEditorProps } from "@/components/organisms/image-annotation-editor/types";

const ClientImageAnnotationEditor = lazy(
	() => import("@/components/organisms/image-annotation-editor.client"),
);

export const ImageAnnotationEditor = (props: ImageAnnotationEditorProps) => (
	<ClientOnly fallback={null}>
		<Suspense fallback={null}>
			<ClientImageAnnotationEditor {...props} />
		</Suspense>
	</ClientOnly>
);
