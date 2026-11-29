import { Camera, CircleCheck, LoaderCircle, TriangleAlert } from "lucide-react";
import {
	assessPhoto,
	type CapturedPhotoQuality,
	type LightingDirection,
	type LiveQuality,
	QUALITY_STATUS,
	type QualityStatus,
	qualitySuggestion,
} from "@/lib/camera/quality";

const adviceTones: Record<
	"overlay" | "panel",
	Record<QualityStatus, string>
> = {
	overlay: {
		good: "text-surface/85",
		warning: "text-amber-100",
		poor: "font-semibold text-error-light",
		unknown: "text-surface/85",
	},
	panel: {
		good: "text-neutral-dark",
		warning: "text-amber-900",
		poor: "font-semibold text-error",
		unknown: "text-neutral-dark",
	},
};

type QualityPresentation = {
	title: string;
	Icon: typeof Camera;
};

const liveTones: Record<QualityStatus, string> = {
	good: "text-success-light",
	warning: "text-amber-300",
	poor: "text-error-light",
	unknown: "text-surface/75",
};
const tones: Record<QualityStatus, string> = {
	good: "text-success",
	warning: "text-amber-900",
	poor: "text-error",
	unknown: "text-neutral-dark",
};
const focusLabels: Record<QualityStatus, string> = {
	good: "Sharp",
	warning: "Soft",
	poor: "Possibly blurry",
	unknown: "Unknown",
};
const stabilityLabels: Record<QualityStatus, string> = {
	good: "Steady",
	warning: "Moving",
	poor: "High movement",
	unknown: "Unknown",
};
const photoQualityLabels: Record<QualityStatus, string> = {
	good: "Good",
	warning: "Fair",
	poor: "Poor",
	unknown: "Not checked",
};
const lightingLabels: Record<LightingDirection, string> = {
	balanced: "Balanced",
	dark: "Too dark",
	bright: "Too bright",
	mixed: "Mixed lighting",
	unknown: "Unknown",
};

type IndicatorProps = {
	quality: LiveQuality;
	torchSupported: boolean;
	torchEnabled: boolean | null;
	torchPending: boolean;
};

const statusPresentations: Record<QualityStatus, QualityPresentation> = {
	good: { title: "Good capture conditions", Icon: CircleCheck },
	warning: { title: "Adjust capture conditions", Icon: TriangleAlert },
	poor: { title: "Adjust capture conditions", Icon: TriangleAlert },
	unknown: { title: "Checking conditions", Icon: LoaderCircle },
};

const unavailablePresentation: QualityPresentation = {
	title: "Quality unavailable",
	Icon: Camera,
};

const getStatusPresentation = (quality: LiveQuality) =>
	quality.unavailable
		? unavailablePresentation
		: statusPresentations[quality.overall];

const needsAdjustment = (status: QualityStatus) =>
	status === QUALITY_STATUS.poor || status === QUALITY_STATUS.warning;

const QualitySuggestion = ({
	quality,
	torchSupported,
	torchEnabled,
}: Pick<IndicatorProps, "quality" | "torchSupported" | "torchEnabled">) =>
	!quality.unavailable &&
	needsAdjustment(quality.overall) && (
		<p className="m-0 text-xs leading-4 text-surface/90">
			{qualitySuggestion(quality, torchSupported, torchEnabled)}
		</p>
	);

const LiveQualityIndicator = ({
	quality,
	torchSupported,
	torchEnabled,
	torchPending,
}: IndicatorProps) => {
	const { title, Icon: StatusIcon } = getStatusPresentation(quality);
	const DisplayIcon =
		torchPending && quality.overall === QUALITY_STATUS.unknown
			? Camera
			: StatusIcon;
	const checks = [
		{
			label: "Focus",
			status: quality.focus,
			value: focusLabels[quality.focus],
		},
		{
			label: "Lighting",
			status: quality.lighting,
			value: lightingLabels[quality.lightingDirection],
		},
		{
			label: "Stability",
			status: quality.stability,
			value: stabilityLabels[quality.stability],
		},
	];
	return (
		<section
			aria-label="Live camera quality"
			className="pointer-events-none absolute left-1/2 top-3 z-10 w-[calc(100%_-_1.5rem)] max-w-[22rem] -translate-x-1/2 rounded-xl border border-surface/20 bg-secondary/40 p-2.5 text-surface shadow-lg backdrop-blur-md"
		>
			<div className="flex flex-col gap-1.5">
				<div className="flex items-center gap-2">
					<DisplayIcon
						aria-hidden="true"
						className={`size-4 shrink-0 ${quality.overall === QUALITY_STATUS.unknown && !quality.unavailable && !torchPending ? "animate-spin text-surface" : quality.unavailable ? "text-surface" : liveTones[quality.overall]}`}
					/>
					<output
						className="m-0 text-sm font-semibold leading-5 text-surface"
						aria-live="polite"
					>
						{quality.overall === QUALITY_STATUS.unknown &&
						!quality.unavailable ? (
							<span className="sr-only">{title}…</span>
						) : (
							title
						)}
					</output>
				</div>
				<dl className="grid w-full grid-cols-3 gap-2 text-sm leading-5">
					{checks.map(({ label, status, value }) => (
						<div key={label} className="min-w-0 text-center">
							<dt className="text-sm text-surface/80">{label}</dt>
							<dd className={`m-0 font-semibold ${liveTones[status]}`}>
								{status === QUALITY_STATUS.unknown && !quality.unavailable ? (
									<span
										aria-hidden="true"
										className="mx-auto my-1 block h-3 w-14 animate-pulse rounded-sm bg-surface/30"
									/>
								) : (
									value
								)}
							</dd>
						</div>
					))}
				</dl>
				<QualitySuggestion
					quality={quality}
					torchSupported={torchSupported}
					torchEnabled={torchEnabled}
				/>
			</div>
			<p className="sr-only">
				Focus estimates sharpness, not autofocus. Stability estimates scene
				motion, not camera shake. The center box is a framing guide, not an
				autofocus control. Preview resolution is not still-photo resolution.
			</p>
		</section>
	);
};

export const CameraLiveQuality = (props: IndicatorProps) => (
	<LiveQualityIndicator {...props} />
);

type CapturedPhotoSummaryProps = {
	quality: CapturedPhotoQuality | null;
	isAnalyzing?: boolean;
	width: number;
	height: number;
	fileSize: string;
	bytes: number;
	onRetake?: () => void;
	variant?: "panel" | "overlay";
};

type PhotoMetric = {
	label: string;
	value: string;
	status: QualityStatus;
};

const getSummaryPresentation = (
	variant: NonNullable<CapturedPhotoSummaryProps["variant"]>,
	status: QualityStatus,
	metrics: PhotoMetric[],
) => {
	const isOverlay = variant === "overlay";
	return {
		sectionClass: isOverlay
			? "pointer-events-none absolute left-1/2 top-3 z-10 w-[calc(100%_-_1.5rem)] max-w-[30rem] -translate-x-1/2 rounded-xl border border-surface/25 bg-secondary/65 p-2.5 text-left text-surface shadow-lg backdrop-blur-md"
			: "min-w-0 shrink-0 border-b border-border/60 px-4 pb-4",
		heading: isOverlay
			? `Photo quality · ${photoQualityLabels[status]}`
			: "Photo details",
		headingClass: isOverlay ? "text-surface" : "sr-only",
		labelClass: isOverlay ? "text-surface/70" : "text-neutral-dark",
		metrics: isOverlay ? metrics.slice(1) : metrics,
		metricGridClass: isOverlay ? "grid-cols-3" : "grid-cols-2",
		valueTones: isOverlay ? liveTones : tones,
		adviceTone: adviceTones[isOverlay ? "overlay" : "panel"][status],
	};
};

export const CapturedPhotoSummary = ({
	quality,
	isAnalyzing = false,
	width,
	height,
	fileSize,
	bytes,
	onRetake,
	variant = "panel",
}: CapturedPhotoSummaryProps) => {
	const assessment = assessPhoto({
		width,
		height,
		bytes,
		quality,
	});
	const qualityStatus = assessment.overall;
	const shown = (value: string) => (isAnalyzing ? "Checking…" : value);
	const metrics: PhotoMetric[] = [
		{
			label: "Photo quality",
			value: shown(photoQualityLabels[qualityStatus]),
			status: qualityStatus,
		},
		{
			label: "Resolution",
			value: `${width} × ${height}`,
			status: assessment.resolution,
		},
		{ label: "File size", value: fileSize, status: assessment.fileSize },
		{
			label: "Sharpness",
			value: shown(focusLabels[quality?.focus ?? QUALITY_STATUS.unknown]),
			status: quality?.focus ?? QUALITY_STATUS.unknown,
		},
		{
			label: "Lighting",
			value: shown(lightingLabels[quality?.lightingDirection ?? "unknown"]),
			status: quality?.lighting ?? QUALITY_STATUS.unknown,
		},
		{
			label: "Stability",
			value: shown(
				stabilityLabels[quality?.stability ?? QUALITY_STATUS.unknown],
			),
			status: quality?.stability ?? QUALITY_STATUS.unknown,
		},
	];
	const presentation = getSummaryPresentation(
		variant,
		assessment.overall,
		metrics,
	);

	return (
		<section
			aria-labelledby="captured-photo-summary-heading"
			className={presentation.sectionClass}
		>
			<h2
				id="captured-photo-summary-heading"
				className={`m-0 text-sm font-semibold ${presentation.headingClass}`}
			>
				{isAnalyzing ? "Checking captured photo…" : presentation.heading}
			</h2>
			<dl
				className={`m-0 mt-3 grid ${presentation.metricGridClass} gap-x-3 gap-y-3`}
			>
				{presentation.metrics.map(({ label, value, status }) => (
					<div key={label} className="min-w-0">
						<dt className={`text-sm leading-5 ${presentation.labelClass}`}>
							{label}
						</dt>
						<dd
							className={`m-0 mt-0.5 break-words text-sm font-semibold leading-5 tabular-nums ${presentation.valueTones[status]}`}
						>
							{value}
						</dd>
					</div>
				))}
			</dl>
			<p
				role={isAnalyzing || assessment.advice ? "status" : undefined}
				className={`m-0 mt-3 text-sm leading-5 ${presentation.adviceTone}`}
			>
				{isAnalyzing
					? "Checking sharpness and lighting on the captured photo."
					: (assessment.advice ??
						"Sharpness and lighting are estimates from this photo; sharpness is not an autofocus measurement.")}
			</p>
			{onRetake && (
				<button
					type="button"
					onClick={onRetake}
					className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-md border border-border px-3 text-sm font-medium text-secondary transition-colors hover:bg-primary-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [@media(pointer:fine)]:min-h-8"
				>
					Retake photo
				</button>
			)}
		</section>
	);
};
