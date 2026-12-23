// Which area of the app a command belongs to, for the headings of the Keyboard shortcuts section. A command has no
// area of its own: its id says it, pi's action ids by their names (`app.session.*`), this page's by their prefix
// (`panes.*`) or by the thing they name (`rename-session`).

/** The areas, in the order the section lists them. */
export const AREAS = [
	"sessions",
	"messages",
	"writing",
	"models",
	"transcript",
	"tree",
	"panes",
	"terminals",
	"general",
	"extensions",
] as const;

/** One area of the app. */
export type Area = (typeof AREAS)[number];

/** What an area's command ids look like, the first that fits wins. */
const LOOKS: readonly (readonly [RegExp, Area])[] = [
	[/^app\.session\.|(^|-)session(-|$)/, "sessions"],
	[/^tui\.input\.|^app\.message\.|^app\.interrupt$|^app\.clipboard\./, "messages"],
	[/^app\.thinking\.toggle$|^app\.tools\./, "transcript"],
	[/^app\.models?\.|^app\.thinking\.|(^|-)models?(-|$)/, "models"],
	[/^app\.tree\./, "tree"],
	[/^panes\./, "panes"],
	[/^terminal\./, "terminals"],
];

/** The area of the command `id`; General for an id no area claims. */
export function areaOf(id: string): Area {
	return LOOKS.find(([looks]) => looks.test(id))?.[1] ?? "general";
}
