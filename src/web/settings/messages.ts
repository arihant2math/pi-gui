// The words of the settings modal, its rows, and the Notifications and Appearance sections.

const percent = new Intl.NumberFormat(undefined, { style: "percent" });

export const messages = {
	settings: "Settings",
	sections: "Settings sections",
	close: "Close",
	back: "Back",
	retry: "Retry",
	copyPath: "Copy path",
	clearSearch: "Clear search",
	notifications: "Notifications",
	ping: "Ping when a run finishes",
	pingMeans: "Plays a short sound as a session finishes or stops with an error.",
	appearance: "Appearance",
	theme: "Theme",
	themes: { system: "System", light: "Light", dark: "Dark" },
	threadList: "Show every project's sessions in one list",
	threadListMeans: "Settle the ones you're done with to put them away.",
	textSize: "Text size",
	smallerText: "Smaller text",
	biggerText: "Bigger text",
	resetTextSize: "Reset",
	percent: (factor: number) => percent.format(factor),
	piTheme: "Pi theme",
	piThemeHint: "Colors exported sessions. Pi in the terminal uses it too.",
	piThemes: { system: "App colors", dark: "Dark", light: "Light" },
};
