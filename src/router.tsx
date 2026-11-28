import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import {
	RouteErrorPage,
	RouteNotFoundPage,
	RoutePendingPage,
} from "@/components/organisms/route-state-page";
import { APP_BASE_PATH } from "@/lib/constants";
import { logger } from "@/lib/logger";
import { routeTree } from "@/routeTree.gen";

export const getRouter = () => {
	const router = createTanStackRouter({
		basepath: APP_BASE_PATH,
		routeTree,
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		defaultErrorComponent: RouteErrorPage,
		defaultNotFoundComponent: RouteNotFoundPage,
		defaultPendingComponent: RoutePendingPage,
		defaultPendingMs: 200,
		defaultPendingMinMs: 150,
		defaultOnCatch: (error, errorInfo) =>
			logger.error("React error boundary caught an error", error, errorInfo),
	});

	return router;
};

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
