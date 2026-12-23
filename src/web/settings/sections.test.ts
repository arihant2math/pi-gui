// The rules the settings modal draws its sections by.

import assert from "node:assert/strict";
import { test } from "node:test";
import { type SettingsSection, sectionGroups, shownSection } from "./sections.ts";

const section = (id: string, group?: string): SettingsSection => ({ id, title: id, group, component: () => null });

test("the unnamed group comes first, and a group's sections stand together", () => {
	const groups = sectionGroups([section("models", "Agent"), section("appearance"), section("providers", "Agent")]);
	assert.deepEqual(
		groups.map((group) => [group.heading, group.sections.map((each) => each.id)]),
		[
			[undefined, ["appearance"]],
			["Agent", ["models", "providers"]],
		],
	);
});

test("an unknown id shows the first section, or a phone's list", () => {
	const sections = [section("pi"), section("appearance")];
	assert.equal(shownSection(sections, "appearance", true)?.id, "appearance");
	assert.equal(shownSection(sections, "gone", false)?.id, "pi");
	assert.equal(shownSection(sections, "gone", true), undefined);
});
