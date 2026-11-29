import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_FAVICON_URL } from "@/lib/constants";

export type RouteStatePageProps = {
	code: string;
	title: string;
	description: ReactNode;
	children: ReactNode;
};

export const RouteStatePage = ({
	code,
	title,
	description,
	children,
}: RouteStatePageProps) => (
	<main className="grid min-h-svh place-items-center bg-linear-to-br from-frost via-primary-light to-surface px-5 py-8 sm:px-8">
		<section className="w-full max-w-2xl rounded-large border border-white/70 bg-surface/90 p-6 shadow-md shadow-secondary/10 backdrop-blur-xl sm:p-10">
			<Link
				to="/"
				aria-label="Annotarama home"
				className="inline-flex min-h-11 items-center gap-2.5 rounded-xl text-medium font-semibold tracking-[-0.03em] text-secondary"
			>
				<img src={APP_FAVICON_URL} alt="" width="36" height="36" />
				<span>Annotarama</span>
			</Link>

			<div className="mt-12">
				<p
					className={
						code === "404"
							? "text-heading-1 font-semibold leading-none tracking-[-0.08em] text-primary"
							: "text-small font-semibold tracking-[0.12em] text-primary"
					}
				>
					{code}
				</p>
				<h1 className="mt-3 text-heading-4 font-semibold leading-[1.05] tracking-[-0.04em] text-secondary text-balance sm:text-heading-3">
					{title}
				</h1>
				<p className="mt-4 max-w-prose text-regular leading-relaxed text-neutral-dark">
					{description}
				</p>
			</div>

			<div className="mt-8 flex flex-wrap gap-3">{children}</div>
		</section>
	</main>
);
