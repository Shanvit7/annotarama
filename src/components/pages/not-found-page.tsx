import { Link } from "@tanstack/react-router";
import { RouteStatePage } from "@/components/organisms/route-state-page";

export const RouteNotFoundPage = () => (
	<RouteStatePage
		code="404"
		title="Page not found."
		description="We couldn’t find that page. Check the address or return to Annotarama."
	>
		<Link
			to="/"
			className="inline-flex min-h-11 items-center font-semibold text-primary underline decoration-accent underline-offset-4 transition-colors hover:text-primary-hover motion-reduce:transition-none"
		>
			Return to Annotarama
		</Link>
	</RouteStatePage>
);
