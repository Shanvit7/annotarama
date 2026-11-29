import type {
	TorchCapabilities,
	TorchConstraints,
} from "@/lib/camera/camera-types";

export const getTorchCapabilities = (track: MediaStreamTrack) =>
	track.getCapabilities?.() as
		| (MediaTrackCapabilities & TorchCapabilities)
		| undefined;

export const applyTorchConstraints = async (
	track: MediaStreamTrack,
	enabled: boolean,
) => {
	const constraints: TorchConstraints = track.getConstraints();
	constraints.advanced = [
		...(constraints.advanced ?? []).map(({ torch: _torch, ...rest }) => rest),
		{ torch: enabled },
	];
	await track.applyConstraints(constraints);
	// A resolved constraint is not confirmation that the hardware changed.
	return track.getSettings().torch;
};
