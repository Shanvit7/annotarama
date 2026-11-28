import { useEffect } from "react";
import {
	getOrCreatePhotoSessionId,
	startPhotoDraftCleanup,
} from "@/lib/photo-drafts";

export const PhotoDraftCleanup = () => {
	useEffect(() => {
		getOrCreatePhotoSessionId();
		return startPhotoDraftCleanup();
	}, []);
	return null;
};
