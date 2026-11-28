import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

const THROWN_MESSAGE =
	"Annotarama analytics check: intentional uncaught error (safe to ignore)";

const TestingErrorPage = () => {
	useEffect(() => {
		// Async so the throw surfaces as a real window error event, the same path
		// the analytics error tracker listens to, instead of React's boundary.
		const timer = setTimeout(() => {
			throw new Error(THROWN_MESSAGE);
		}, 0);
		return () => clearTimeout(timer);
	}, []);

	return (
		<main className="grid min-h-svh place-items-center bg-surface p-6">
			<div className="w-full max-w-md rounded-2xl border border-border/60 p-6 text-center shadow-sm">
				<h1 className="text-lg font-semibold text-secondary">
					Testing error reporting
				</h1>
				<p className="mt-2 text-sm text-neutral-dark">
					This page throws an uncaught error on load so you can confirm the
					error shows up in analytics. Leave and reload the page to repeat.
				</p>
				<p className="mt-4 rounded-lg bg-surface-muted p-3 font-mono text-tiny break-words text-neutral-dark">
					{THROWN_MESSAGE}
				</p>
			</div>
		</main>
	);
};

export const Route = createFileRoute("/testing-error")({
	component: TestingErrorPage,
});
