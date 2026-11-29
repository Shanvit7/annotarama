export const formatFileSize = (bytes: number) => {
	if (bytes < 1_000) return `${bytes} B`;
	const isMegabytes = bytes >= 1_000_000;
	const unitSize = isMegabytes ? 1_000_000 : 1_000;
	const unit = isMegabytes ? "MB" : "KB";
	return `${(bytes / unitSize).toFixed(1)} ${unit}`;
};
