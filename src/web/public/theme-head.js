// From Pi Roam (apps/roam/plugins/chrome/theme-head.ts), as a static file reading this page's key.
//
// The person's theme before the page's first paint: a light or dark theme kept on this device (app/theme.ts) goes
// onto <html> and into a theme-color tag of its own, first in the head; System, or nothing kept, leaves both to the
// device. Without it the first frame follows the device, and a light preference on a dark device flashes dark.
(() => {
	let theme;
	try {
		theme = JSON.parse(localStorage.getItem("pi-gui.theme"));
	} catch {
		return;
	}
	if (theme !== "light" && theme !== "dark") return;
	document.documentElement.dataset.colorScheme = theme;
	const color = document.createElement("meta");
	color.name = "theme-color";
	color.content = { light: "#fcfcfc", dark: "#1b1b1b" }[theme];
	color.setAttribute("data-chosen-theme-color", "");
	document.head.prepend(color);
})();
