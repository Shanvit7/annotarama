import betterlytics from "@betterlytics/tracker";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { Toaster } from "@yusufceng1z/ding-react";
import { useEffect } from "react";
import { AnnotationConfirmation } from "@/components/molecules/annotation-confirmation";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
	APP_FAVICON_URL,
	APP_IS_DEVELOPMENT,
	APP_REACT_SCAN_ENABLED,
} from "@/lib/constants";
import {
	getOrCreatePhotoSessionId,
	startPhotoDraftCleanup,
} from "@/lib/photo-drafts";

import appCss from "@/styles.css?url";

const PhotoDraftCleanup = () => {
	useEffect(() => {
		getOrCreatePhotoSessionId();
		return startPhotoDraftCleanup();
	}, []);
	return null;
};

const RootDocument = ({ children }: { children: React.ReactNode }) => {
	useEffect(() => {
		if (APP_IS_DEVELOPMENT) return;
		betterlytics.init("shanvit7-mwzbnwag", {
			trackErrors: true,
			trackConsoleErrors: true,
			enableWebVitals: true,
		});
	}, []);

	return (
		<html lang="en">
			<head>
				{APP_IS_DEVELOPMENT && APP_REACT_SCAN_ENABLED && (
					<script type="module" src="/src/react-scan.ts" />
				)}
				<HeadContent />
			</head>
			<body>
				<TooltipProvider delayDuration={300}>
					<PhotoDraftCleanup />
					{children}
					<AnnotationConfirmation />
					<Toaster position="top-center" theme="light" />
				</TooltipProvider>
				<Scripts />
			</body>
		</html>
	);
};

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			{
				title: "Annotarama",
			},
		],
		links: [
			{
				rel: "icon",
				type: "image/svg+xml",
				href: APP_FAVICON_URL,
			},
			{
				rel: "stylesheet",
				href: appCss,
			},
		],
	}),
	shellComponent: RootDocument,
});
