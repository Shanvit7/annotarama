import { createFileRoute } from "@tanstack/react-router";
import { CapturePage } from "@/components/pages/capture-page";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/capture")({
	head: () =>
		seoHead({
			title: "Capture a photo — Annotarama",
			description: "Take or upload a photo to annotate.",
			path: "/capture",
			noindex: true,
		}),
	component: CapturePage,
});
