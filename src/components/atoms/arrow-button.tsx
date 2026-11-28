import { ArrowLeft } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

type ArrowButtonProps = ComponentProps<"button"> & {
	text: string;
};

export const ArrowButton = ({
	text,
	className,
	type = "button",
	...props
}: ArrowButtonProps) => (
	<button
		type={type}
		className={cn(
			"group/arrow relative inline-flex h-9 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-primary/70 bg-surface px-4 text-xs font-semibold tracking-tight text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60",
			className,
		)}
		{...props}
	>
		<span className="absolute inset-0 flex translate-x-full items-center justify-center bg-primary text-surface transition-transform duration-300 ease-out group-hover/arrow:translate-x-0 group-focus-visible/arrow:translate-x-0 motion-reduce:transition-none">
			<ArrowLeft aria-hidden="true" className="size-4" />
		</span>
		<span className="absolute flex items-center justify-center whitespace-nowrap transition-transform duration-300 ease-in-out group-hover/arrow:-translate-x-full group-focus-visible/arrow:-translate-x-full motion-reduce:transition-none">
			{text}
		</span>
		<span className="invisible relative whitespace-nowrap">{text}</span>
	</button>
);
