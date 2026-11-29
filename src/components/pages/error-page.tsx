import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { RouteStatePage } from "@/components/organisms/route-state-page";
import { SUPPORT_EMAIL } from "@/lib/constants";
import { logger } from "@/lib/logger";

export const RouteErrorPage = ({ error, reset }: ErrorComponentProps) => {
	useEffect(() => {
		logger.error("Route error", error);
	}, [error]);

	return (
		<RouteStatePage
			code="Error"
			title="We couldn’t load this page."
			description={
				<>
					Sorry about this. We’ve notified our team, and they’re looking into
					it. If the problem continues, email us at{" "}
					<a
						href={`mailto:${SUPPORT_EMAIL}`}
						className="font-semibold text-primary underline decoration-accent underline-offset-4 transition-colors hover:text-primary-hover motion-reduce:transition-none"
					>
						{SUPPORT_EMAIL}
					</a>
					, and we’ll look into it.
				</>
			}
		>
			<button
				type="button"
				className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-primary px-6 font-semibold text-surface transition-colors duration-200 hover:bg-primary-hover motion-reduce:transition-none"
				onClick={reset}
			>
				Try again
			</button>
			<Link
				to="/"
				className="inline-flex min-h-12 items-center justify-center rounded-full border border-border px-6 font-semibold text-secondary transition-colors duration-200 hover:bg-primary-light motion-reduce:transition-none"
			>
				Go to homepage
			</Link>
		</RouteStatePage>
	);
};
