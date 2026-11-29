export const QUALITY_STATUS = {
	good: "good",
	warning: "warning",
	poor: "poor",
	unknown: "unknown",
} as const;
export type QualityStatus =
	(typeof QUALITY_STATUS)[keyof typeof QUALITY_STATUS];

const LIGHTING_DIRECTION = {
	dark: "dark",
	bright: "bright",
	mixed: "mixed",
	balanced: "balanced",
	unknown: "unknown",
} as const;
export type LightingDirection =
	(typeof LIGHTING_DIRECTION)[keyof typeof LIGHTING_DIRECTION];
export type PhotoAssessment = {
	resolution: QualityStatus;
	fileSize: QualityStatus;
	overall: QualityStatus;
	advice: string | null;
};
export type PixelMetrics = {
	meanLuma: number;
	darkFraction: number;
	brightFraction: number;
	laplacianVariance: number | null;
};
export type QualityChecks = {
	focus: QualityStatus;
	lighting: QualityStatus;
	stability: QualityStatus;
	lightingDirection: LightingDirection;
};
export type CapturedPhotoQuality = Pick<
	QualityChecks,
	"focus" | "lighting" | "lightingDirection" | "stability"
>;

export const unknownCapturedPhotoQuality: CapturedPhotoQuality = {
	focus: QUALITY_STATUS.unknown,
	lighting: QUALITY_STATUS.unknown,
	lightingDirection: "unknown",
	stability: QUALITY_STATUS.unknown,
};
export type LiveQuality = QualityChecks & {
	overall: QualityStatus;
	preview: { width: number; height: number } | null;
	unavailable: boolean;
};

export const unknownChecks: QualityChecks = {
	focus: QUALITY_STATUS.unknown,
	lighting: QUALITY_STATUS.unknown,
	stability: QUALITY_STATUS.unknown,
	lightingDirection: LIGHTING_DIRECTION.unknown,
};
export const unknownQuality: LiveQuality = {
	...unknownChecks,
	overall: QUALITY_STATUS.unknown,
	preview: null,
	unavailable: false,
};

export type FocusThresholds = { good: number; warning: number };
// Old preview-only thresholds; retained for direct metric callers and tests.
const PREVIEW_FOCUS_THRESHOLDS: FocusThresholds = { good: 150, warning: 60 };
// Provisional object-photo thresholds: clean silhouettes can score 40–120
// without being blurry; retain a higher good cutoff for genuinely soft detail.
export const NATIVE_FOCUS_THRESHOLDS: FocusThresholds = {
	good: 250,
	warning: 25,
};

// Largest native (unscaled) square used for still-photo focus analysis.
const NATIVE_ANALYSIS_SIZE = 512;

// Centers a native-resolution square inside the image so focus is measured on
// real sensor pixels instead of an image-wide downsample that hides softness.
export const nativeCropRect = (width: number, height: number) => {
	const size = Math.min(NATIVE_ANALYSIS_SIZE, width, height);
	return {
		sx: Math.round((width - size) / 2),
		sy: Math.round((height - size) / 2),
		width: size,
		height: size,
	};
};

// Sharpness must come from native pixels, but exposure must describe the whole
// frame: a centre crop can be all dark clothing on a bright scene. So the two
// measurements are taken from different passes and merged here.
export const combineCapturedMetrics = (
	focusSample: PixelMetrics,
	lightingSample: PixelMetrics,
): PixelMetrics => ({
	...lightingSample,
	laplacianVariance: focusSample.laplacianVariance,
});

export const analysisSize = (width: number, height: number) => {
	const scale = Math.min(1, 320 / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	};
};

export const rgbaToGray = (rgba: Uint8ClampedArray, gray: Uint8Array) => {
	for (let i = 0; i < gray.length; i++) {
		const p = i * 4;
		gray[i] = Math.round(
			0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2],
		);
	}
};

export const analyzeGray = (
	gray: Uint8Array,
	width: number,
	height: number,
): PixelMetrics | null => {
	const n = width * height;
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0 ||
		n !== gray.length
	)
		return null;
	let total = 0;
	let dark = 0;
	let bright = 0;
	for (const y of gray) {
		total += y;
		if (y <= 15) dark++;
		if (y >= 240) bright++;
	}
	let sum = 0;
	let sumSq = 0;
	let count = 0;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const l =
				gray[i - width] +
				gray[i + width] +
				gray[i - 1] +
				gray[i + 1] -
				4 * gray[i];
			sum += l;
			sumSq += l * l;
			count++;
		}
	}
	return {
		meanLuma: total / n,
		darkFraction: dark / n,
		brightFraction: bright / n,
		laplacianVariance: count
			? Math.max(0, sumSq / count - (sum / count) ** 2)
			: null,
	};
};

export const sceneMotion = (
	current: Uint8Array,
	previous: Uint8Array | null,
	width: number,
	gapMs: number,
) => {
	if (
		!previous ||
		!current.length ||
		current.length !== previous.length ||
		!Number.isInteger(width) ||
		width <= 0 ||
		!Number.isFinite(gapMs) ||
		gapMs <= 0 ||
		current.length % width !== 0
	)
		return null;
	let exposure = 0;
	for (let i = 0; i < current.length; i++) exposure += current[i] - previous[i];
	exposure /= current.length;

	// Average 4×4 blocks before comparing: sensor noise and tiny handheld
	// jitter must not count as large scene motion. Ignore global exposure drift.
	// ponytail: additive exposure correction; spatial flicker can still register.
	const height = current.length / width;
	let total = 0;
	for (let y = 0; y < height; y += 4) {
		for (let x = 0; x < width; x += 4) {
			let difference = 0;
			let count = 0;
			for (let dy = y; dy < Math.min(y + 4, height); dy++) {
				for (let dx = x; dx < Math.min(x + 4, width); dx++) {
					const i = dy * width + dx;
					difference += current[i] - previous[i];
					count++;
				}
			}
			total += Math.abs(difference / count - exposure) * count;
		}
	}
	return (total / current.length) * (200 / gapMs);
};

export const assessPhoto = ({
	width,
	height,
	bytes,
	quality,
}: {
	width: number;
	height: number;
	bytes: number;
	quality: CapturedPhotoQuality | null;
}): PhotoAssessment => {
	if (
		!Number.isFinite(width) ||
		!Number.isFinite(height) ||
		!Number.isFinite(bytes) ||
		width <= 0 ||
		height <= 0 ||
		bytes < 0
	) {
		return {
			resolution: QUALITY_STATUS.unknown,
			fileSize: QUALITY_STATUS.unknown,
			overall: QUALITY_STATUS.unknown,
			advice: "Photo details could not be checked.",
		};
	}

	const megapixels = (width * height) / 1_000_000;
	let resolution: QualityStatus;
	switch (true) {
		case megapixels < 1:
			resolution = QUALITY_STATUS.poor;
			break;
		case megapixels < 2:
			resolution = QUALITY_STATUS.warning;
			break;
		default:
			resolution = QUALITY_STATUS.good;
	}
	const fileSize =
		bytes < 100_000 ? QUALITY_STATUS.warning : QUALITY_STATUS.good;
	const statuses = [
		resolution,
		fileSize,
		quality?.focus ?? QUALITY_STATUS.unknown,
		quality?.lighting ?? QUALITY_STATUS.unknown,
	];
	let overall: QualityStatus;
	switch (true) {
		case statuses.includes(QUALITY_STATUS.poor):
			overall = QUALITY_STATUS.poor;
			break;
		case statuses.includes(QUALITY_STATUS.warning):
			overall = QUALITY_STATUS.warning;
			break;
		case statuses.includes(QUALITY_STATUS.unknown):
			overall = QUALITY_STATUS.unknown;
			break;
		default:
			overall = QUALITY_STATUS.good;
	}
	let advice: string | null;
	switch (true) {
		case resolution === QUALITY_STATUS.poor:
			advice =
				"Low resolution — use a higher-resolution camera for more detail.";
			break;
		case quality?.focus === QUALITY_STATUS.poor:
			advice = "Photo looks soft — retake if fine detail matters.";
			break;
		case quality?.lighting === QUALITY_STATUS.poor:
			advice = "Photo lighting may hide detail — adjust the light and retake.";
			break;
		case resolution === QUALITY_STATUS.warning:
			advice = "Resolution is limited — retake if you need fine detail.";
			break;
		case fileSize === QUALITY_STATUS.warning:
			advice =
				"File is unusually small — check image detail before annotating.";
			break;
		case quality?.focus === QUALITY_STATUS.warning:
			advice = "Photo may look soft — retake if fine detail matters.";
			break;
		case quality?.lighting === QUALITY_STATUS.warning:
			advice = "Photo lighting may hide detail — adjust the light and retake.";
			break;
		case overall === QUALITY_STATUS.unknown:
			advice =
				"Sharpness or lighting could not be checked. Inspect the photo before annotating.";
			break;
		default:
			advice = null;
	}

	return { resolution, fileSize, overall, advice };
};

export const overallStatus = (checks: QualityChecks): QualityStatus => {
	const statuses = [checks.focus, checks.lighting, checks.stability];
	if (statuses.includes(QUALITY_STATUS.poor)) return QUALITY_STATUS.poor;
	if (statuses.includes(QUALITY_STATUS.warning)) return QUALITY_STATUS.warning;
	if (statuses.includes(QUALITY_STATUS.unknown)) return QUALITY_STATUS.unknown;
	return QUALITY_STATUS.good;
};

export const classifyQuality = (
	metrics: PixelMetrics,
	motion: number | null,
	focusThresholds: FocusThresholds = PREVIEW_FOCUS_THRESHOLDS,
): QualityChecks => {
	const { meanLuma, darkFraction, brightFraction, laplacianVariance } = metrics;
	const dark = meanLuma < 60 || darkFraction >= 0.1;
	const bright = meanLuma > 195 || brightFraction >= 0.1;
	let lighting: QualityStatus;
	switch (true) {
		case meanLuma < 40 ||
			meanLuma > 220 ||
			darkFraction > 0.25 ||
			brightFraction > 0.25:
			lighting = QUALITY_STATUS.poor;
			break;
		case dark || bright:
			lighting = QUALITY_STATUS.warning;
			break;
		default:
			lighting = QUALITY_STATUS.good;
	}

	let focus: QualityStatus;
	switch (true) {
		case laplacianVariance === null:
			focus = QUALITY_STATUS.unknown;
			break;
		case typeof laplacianVariance === "number" &&
			laplacianVariance > focusThresholds.good:
			focus = QUALITY_STATUS.good;
			break;
		case typeof laplacianVariance === "number" &&
			laplacianVariance >= focusThresholds.warning:
			focus = QUALITY_STATUS.warning;
			break;
		default:
			focus = QUALITY_STATUS.poor;
	}

	let lightingDirection: LightingDirection;
	switch (true) {
		case dark && bright:
			lightingDirection = LIGHTING_DIRECTION.mixed;
			break;
		case dark:
			lightingDirection = LIGHTING_DIRECTION.dark;
			break;
		case bright:
			lightingDirection = LIGHTING_DIRECTION.bright;
			break;
		default:
			lightingDirection = LIGHTING_DIRECTION.balanced;
	}

	let stability: QualityStatus;
	switch (true) {
		case motion === null:
			stability = QUALITY_STATUS.unknown;
			break;
		case typeof motion === "number" && motion < 3:
			stability = QUALITY_STATUS.good;
			break;
		case typeof motion === "number" && motion <= 8:
			stability = QUALITY_STATUS.warning;
			break;
		default:
			stability = QUALITY_STATUS.poor;
	}

	return { focus, lighting, lightingDirection, stability };
};

// Experimental thresholds: calibrate with the same longest-side 320px preprocessing.
export const createQualityFilter = (
	focusThresholds: FocusThresholds = PREVIEW_FOCUS_THRESHOLDS,
) => {
	let smoothed: PixelMetrics | null = null;
	let smoothedMotion: number | null = null;
	const visible = { ...unknownChecks };
	let candidate = { ...unknownChecks };
	const runs = { focus: 0, lighting: 0, stability: 0 };
	const settled = { focus: false, lighting: false, stability: false };
	const ema = (previous: number | null, next: number | null): number | null =>
		next === null
			? null
			: previous === null
				? next
				: previous + 0.35 * (next - previous);
	return (metrics: PixelMetrics, motion: number | null): QualityChecks => {
		smoothed = {
			meanLuma:
				ema(smoothed?.meanLuma ?? null, metrics.meanLuma) ?? metrics.meanLuma,
			darkFraction:
				ema(smoothed?.darkFraction ?? null, metrics.darkFraction) ??
				metrics.darkFraction,
			brightFraction:
				ema(smoothed?.brightFraction ?? null, metrics.brightFraction) ??
				metrics.brightFraction,
			laplacianVariance: ema(
				smoothed?.laplacianVariance ?? null,
				metrics.laplacianVariance,
			),
		};
		smoothedMotion = ema(smoothedMotion, motion);
		const next = classifyQuality(smoothed, smoothedMotion, focusThresholds);
		for (const key of ["focus", "lighting", "stability"] as const) {
			const same =
				next[key] === candidate[key] &&
				(key !== "lighting" ||
					next.lightingDirection === candidate.lightingDirection);
			runs[key] = same ? runs[key] + 1 : 1;
			// Publish the first valid result at every severity. Otherwise alternating
			// warning/poor samples can leave a working camera in loading forever.
			const firstReading =
				!settled[key] && next[key] !== QUALITY_STATUS.unknown;
			if (
				next[key] === QUALITY_STATUS.unknown ||
				runs[key] >= 3 ||
				firstReading
			) {
				visible[key] = next[key];
				if (next[key] !== QUALITY_STATUS.unknown) settled[key] = true;
				if (key === "lighting")
					visible.lightingDirection = next.lightingDirection;
			}
		}
		candidate = next;
		return { ...visible };
	};
};

export const qualitySuggestion = (
	quality: QualityChecks,
	torchSupported: boolean,
	torchEnabled: boolean | null,
) => {
	for (const severity of [
		QUALITY_STATUS.poor,
		QUALITY_STATUS.warning,
	] as const) {
		if (quality.stability === severity)
			return "Wait for scene movement to settle before capturing.";
		if (quality.lighting === severity) {
			if (quality.lightingDirection === LIGHTING_DIRECTION.mixed)
				return "Avoid glare and deep shadows.";
			if (quality.lightingDirection === LIGHTING_DIRECTION.bright)
				return "Reduce direct light or move away from glare.";
			return torchSupported && torchEnabled === false
				? "Increase light or turn on the torch."
				: "Increase ambient light.";
		}
		if (quality.focus === severity)
			return "Check the target detail; smooth surfaces can look soft.";
	}
	return "Estimates only. You can capture at any time.";
};
