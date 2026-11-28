import { APP_SITE_URL } from "@/lib/constants";

const SITE_NAME = "Annotarama";

type SeoHeadOptions = {
	title: string;
	description: string;
	path: string;
	noindex?: boolean;
};

export const seoHead = ({
	title,
	description,
	path,
	noindex = false,
}: SeoHeadOptions) => {
	const url = `${APP_SITE_URL}${path}`;

	return {
		meta: [
			{ title },
			{ name: "description", content: description },
			...(noindex
				? [{ name: "robots", content: "noindex, nofollow" }]
				: [{ name: "robots", content: "index, follow" }]),
			{ property: "og:type", content: "website" },
			{ property: "og:site_name", content: SITE_NAME },
			{ property: "og:title", content: title },
			{ property: "og:description", content: description },
			{ property: "og:url", content: url },
			{ name: "twitter:card", content: "summary" },
			{ name: "twitter:title", content: title },
			{ name: "twitter:description", content: description },
			{ name: "theme-color", content: "#3c4fc9" },
		],
		links: [{ rel: "canonical", href: url }],
	};
};
