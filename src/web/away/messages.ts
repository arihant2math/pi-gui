// The words of phone access and of the settings of a Mac left alone.

const list = new Intl.ListFormat(undefined);
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/** "1 h 52 min", "9 min": the time to `until`, a minute at least. */
function left(until: number): string {
	const minutes = Math.max(1, Math.round((until - Date.now()) / 60_000));
	const hours = Math.floor(minutes / 60);
	if (hours === 0) return `${minutes} min`;
	return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}

export const messages = {
	connectPhone: "Connect your phone",
	phoneOn: "Phone access is on",
	fullAccess: "Your phone gets full access to Pi on this Mac: every session, the terminals and the settings.",
	batteryOnce: "Keep this Mac awake on battery this time",
	batterySleeps: "This Mac is on battery and may sleep, which cuts your phone off.",
	turnOn: "Turn on",
	turnOff: "Turn off",
	connected: (names: string[]) => `${list.format(names)} ${names.length === 1 ? "is" : "are"} connected.`,
	whileWorking: "Stays on while a session is at work.",
	endsIn: (until: number) => `Turns off in ${left(until)} unless your phone connects.`,
	addPhone: "Add a phone",
	scan: (until: number) => `Scan this in Pi GUI on your iPhone. It works for one phone, until ${clock.format(until)}.`,
	code: "Pairing code",

	away: "Away from this Mac",
	keepAwake: "Keep awake",
	awakeNow: "This Mac is being kept awake now.",
	whileSessions: "While a session is at work",
	whileSessionsMeans: "It sleeps as usual once the session finishes or waits for you.",
	onBattery: "Also on battery",
	onBatteryMeans: "For sessions and for phone access.",
	display: "Keep the display on too",
	workHours: "Stop after",
	workHoursMeans: "Counts from your last message in any session.",
	lidClosed: "Keep awake with the lid closed",
	lidClosedMeans: "Not available. A Mac sleeps when its lid is closed.",
	phoneAccess: "Phone access",
	phoneHours: "Turn off after",
	phoneHoursMeans: "Counts from when your phone was last connected or a session was last at work.",
	hours: "hours",
	notHours: "Enter a number of hours.",
	noPhones: "No phones yet. Add one with the phone button at the foot of the sidebar.",
	phoneConnected: "Connected",
	remove: "Remove",
	removeEllipsis: "Remove…",
	removePhone: (name: string) => `Remove “${name}”?`,
	removeMeans: "It can't connect any more until you add it again.",
};
