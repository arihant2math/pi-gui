// The words of the settings modal, its rows and the Appearance section.

const percent = new Intl.NumberFormat(undefined, { style: "percent" });

export const messages = {
	settings: "Settings",
	sections: "Settings sections",
	close: "Close",
	back: "Back",
	retry: "Retry",
	clearSearch: "Clear search",
	appearance: "Appearance",
	theme: "Theme",
	themes: { system: "System", light: "Light", dark: "Dark" },
	textSize: "Text size",
	smallerText: "Smaller text",
	biggerText: "Bigger text",
	resetTextSize: "Reset",
	percent: (factor: number) => percent.format(factor),
};
