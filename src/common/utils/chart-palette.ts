/** Metrics that have a fixed identity color in session charts. */
export type ChartSeries =
    | "speed"
    | "power"
    | "strokeRate"
    | "heartRate"
    | "distPerStroke"
    | "driveLength"
    | "peakForcePosition"
    | "drive"
    | "recovery";

export type ChartSeriesColors = Readonly<Record<ChartSeries, string>>;

/**
 * Categorical chart hues, each with a step for the light and the dark surface. Every slot is validated
 * against the chart card surfaces (surface-container: #eaefe9 light, #1b211d dark) for lightness band,
 * chroma, contrast and color-vision-deficiency separation. Do not replace a value with an eyeballed one:
 * re-validate any change.
 *
 * In light mode orange, aqua, yellow and magenta sit below 3:1 against the card, so every chart also
 * states its values as text (the average in the chart header, the summary tables).
 */
const PALETTE = {
    light: {
        blue: "#257de0",
        orange: "#f47230",
        aqua: "#00b894",
        yellow: "#f2a600",
        magenta: "#ee7fac",
        green: "#008a17",
        violet: "#6a4ce2",
        red: "#ec4647",
    },
    dark: {
        blue: "#338ced",
        orange: "#e76624",
        aqua: "#00a888",
        yellow: "#d28e05",
        magenta: "#e24d8b",
        green: "#0aac23",
        violet: "#9887ef",
        red: "#eb6263",
    },
} as const;

type PaletteHue = keyof (typeof PALETTE)["light"];

/**
 * Hue per metric. Colors follow the metric, never its position on the page, so a chart keeps its color
 * when another one (e.g. heart rate) is missing. Drive and recovery share a chart: green / magenta is one
 * of the pairs that stays distinguishable under protanopia and deuteranopia in both modes (green / yellow,
 * for instance, does not).
 */
const SERIES_HUES: Readonly<Record<ChartSeries, PaletteHue>> = {
    speed: "blue",
    power: "orange",
    strokeRate: "aqua",
    heartRate: "red",
    distPerStroke: "violet",
    driveLength: "green",
    peakForcePosition: "yellow",
    drive: "green",
    recovery: "magenta",
};

const buildSeriesColors = (mode: keyof typeof PALETTE): ChartSeriesColors =>
    Object.fromEntries(
        Object.entries(SERIES_HUES).map(([series, hue]: [string, PaletteHue]): [string, string] => [
            series,
            PALETTE[mode][hue],
        ]),
    ) as Record<ChartSeries, string>;

export const LIGHT_SERIES_COLORS: ChartSeriesColors = buildSeriesColors("light");
export const DARK_SERIES_COLORS: ChartSeriesColors = buildSeriesColors("dark");

export const getSeriesColors = (isDarkMode: boolean): ChartSeriesColors =>
    isDarkMode ? DARK_SERIES_COLORS : LIGHT_SERIES_COLORS;

/** Appends an alpha channel to a `#rrggbb` color. */
export const hexWithAlpha = (hex: string, alpha: number): string =>
    `${hex}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, "0")}`;

/**
 * Zone colors from easy to hard. Neighbouring zones are validated for color-vision-deficiency separation
 * against the tile surfaces; the dark green is darker than the series green because that one was too close
 * to yellow. Yellow and pink are below 3:1 in light mode, so zones are always labelled with their number.
 */
const ZONE_COLORS: ReadonlyArray<{ light: string; dark: string }> = [
    { light: "#6e7a71", dark: "#88948a" },
    { light: "#257de0", dark: "#338ced" },
    { light: "#008a17", dark: "#12853a" },
    { light: "#f2a600", dark: "#dfa410" },
    { light: "#ec4647", dark: "#dc4a4a" },
    { light: "#6a4ce2", dark: "#a65be0" },
    { light: "#ee7fac", dark: "#e24d8b" },
];

/** CSS color of a zone (0 is the easiest) that follows the color scheme; zones past the last color share it. */
export const getZoneCssColor = (zoneIndex: number): string => {
    const { light, dark }: { light: string; dark: string } =
        ZONE_COLORS[Math.min(zoneIndex, ZONE_COLORS.length - 1)];

    return `light-dark(${light}, ${dark})`;
};

/** CSS color of a series that follows the color scheme, for SVG and HTML (canvas charts need `getSeriesColors`). */
export const getSeriesCssColor = (series: ChartSeries): string =>
    `light-dark(${LIGHT_SERIES_COLORS[series]}, ${DARK_SERIES_COLORS[series]})`;
