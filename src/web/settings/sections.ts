// The settings modal's sections: a registry, and the two rules the modal draws them by (which stand together, which
// one an address shows). A section is one small file that calls `defineSettingsSection`, and one import line in
// `all.ts`; it draws the kit's rows (rows.tsx) and nothing around them, the modal gives it its title and its scroll.

import type { ComponentType } from "react";

/** A section of the settings modal. */
export interface SettingsSection {
	/** Its piece of the address: `?settings=<id>`. */
	id: string;
	/** Sentence case: "Keyboard shortcuts". */
	title: string;
	icon?: ComponentType;
	/** Sections with the same group stand together under its heading; none: the first, unnamed group. */
	group?: string;
	/** What the section draws: rows, headings and notes, one under the other. */
	component: ComponentType;
}

const registered = new Map<string, SettingsSection>();

/** Registers a section. Call it once per section, at a module's top level. */
export function defineSettingsSection(section: SettingsSection): SettingsSection {
	registered.set(section.id, section);
	return section;
}

/** Every section, in the order registered. */
export function settingsSections(): SettingsSection[] {
	return [...registered.values()];
}

/** Sections that stand together, under `heading` or under none. */
export interface SectionGroup {
	heading: string | undefined;
	sections: SettingsSection[];
}

/** `sections` by group: the unnamed group first, then each group where its first section stands. */
export function sectionGroups(sections: SettingsSection[]): SectionGroup[] {
	const groups = Map.groupBy(sections, (section) => section.group);
	const unnamed = groups.get(undefined);
	groups.delete(undefined);
	return [
		...(unnamed === undefined ? [] : [{ heading: undefined, sections: unnamed }]),
		...[...groups].map(([heading, members]) => ({ heading, sections: members })),
	];
}

/**
 * The section an address shows. An id no section has is the modal's start: on a wide viewport the first section, on
 * a phone none (its list of sections).
 */
export function shownSection(sections: SettingsSection[], id: string, narrow: boolean): SettingsSection | undefined {
	return sections.find((section) => section.id === id) ?? (narrow ? undefined : sections[0]);
}
