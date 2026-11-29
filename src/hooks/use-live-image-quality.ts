import { type RefObject, useEffect, useState } from "react";
import { startLiveQuality } from "@/lib/camera/live-quality-sampler";
import { type LiveQuality, unknownQuality } from "@/lib/camera/quality";

// Sample only while the camera preview is live; disabling cancels sampling.
export const useLiveImageQuality = (
	videoRef: RefObject<HTMLVideoElement | null>,
	enabled = true,
) => {
	const [quality, setQuality] = useState<LiveQuality>(unknownQuality);
	useEffect(() => {
		if (!enabled) return;
		const video = videoRef.current;
		if (video) return startLiveQuality(video, setQuality);
	}, [videoRef, enabled]);
	return quality;
};
