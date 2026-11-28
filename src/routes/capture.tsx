import { createFileRoute } from "@tanstack/react-router";
import { CameraCapture } from "@/components/organisms/camera-capture/index";
import { seoHead } from "@/lib/seo";

const CapturePage = () => <CameraCapture />;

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
