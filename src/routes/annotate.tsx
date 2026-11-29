import { createFileRoute } from "@tanstack/react-router";
import { AnnotatePage } from "@/components/pages/annotate-page";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/annotate")({
	head: () =>
		seoHead({
			title: "Annotate a photo — Annotarama",
			description: "Label the details on your captured photo.",
			path: "/annotate",
			noindex: true,
		}),
	component: AnnotatePage,
});
