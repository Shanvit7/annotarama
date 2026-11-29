import { LoaderCircle } from "lucide-react";

export const RoutePendingPage = () => (
	<main className="grid min-h-svh place-items-center bg-surface">
		<output className="flex items-center gap-3 text-sm font-medium text-secondary">
			<LoaderCircle
				aria-hidden="true"
				className="size-5 animate-spin text-primary motion-reduce:animate-none"
			/>
			<span>Loading page…</span>
		</output>
	</main>
);
