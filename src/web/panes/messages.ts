// The words of the pane grid: its tabs, menus and commands, and what its controls are called for those who listen to
// the page.

export const messages = {
	chat: "Chat",
	notAvailable: "Not available",
	viewNotAvailable: "This view isn't available.",
	tabs: "Tabs",
	resize: "Resize",
	close: (pane: string) => `Close ${pane}`,
	closeTab: "Close",
	closeOthers: "Close others",
	closeRight: "Close to the right",
	closeAll: "Close all",
	// The ⋯ at the end of a group's tabs.
	tabActions: "Tab actions",
	// The "+" after a group's tabs.
	addView: "Add a view",
	// The session's views in the window's title row.
	views: "Views",
	focusLeft: "Focus the pane to the left",
	focusRight: "Focus the pane to the right",
	focusUp: "Focus the pane above",
	focusDown: "Focus the pane below",
	moveLeft: "Move the tab left",
	moveRight: "Move the tab right",
	moveUp: "Move the tab up",
	moveDown: "Move the tab down",
	splitRight: "Split right",
	splitDown: "Split down",
	closePane: "Close tab",
	zoomPane: "Zoom the pane",
	previousTab: "Previous tab",
	nextTab: "Next tab",
	goToTab: (number: number) => `Go to tab ${number}`,
};
