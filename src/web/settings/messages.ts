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
	threadList: "Thread list",
	threadListMeans:
		"The sidebar shows every project's sessions in one list. Settle the ones you are done with to put them away.",
	textSize: "Text size",
	smallerText: "Smaller text",
	biggerText: "Bigger text",
	resetTextSize: "Reset",
	percent: (factor: number) => percent.format(factor),
	piTheme: "Pi theme",
	piThemeHint: "Colors exported sessions and what extensions show. Pi in the terminal uses it too.",
	piThemes: { system: "App colors", dark: "Dark", light: "Light" },
};
