import { createFileRoute } from "@tanstack/react-router";
import { RouteNotFoundPage } from "@/components/organisms/route-state-page";
import { seoHead } from "@/lib/seo";

export const Route = createFileRoute("/404")({
	component: RouteNotFoundPage,
	head: () =>
		seoHead({
			title: "Page not found — Annotarama",
			description: "That page does not exist.",
			path: "/404",
			noindex: true,
		}),
});
