import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/pages/home-page";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/")({
	head: () =>
		seoHead({
			title: "Annotarama — mark what needs attention",
			description:
				"Capture a photo, mark what needs attention, and label every detail in the browser. Annotarama keeps your photos on your device.",
			path: "/",
		}),
	component: HomePage,
});
