// The fixture page's registry: a named state of a view, drawn without a server. A fixture is one small file that
// calls `defineFixture`, and one import line in `all.ts`.

import type { ReactNode } from "react";

/** A view over a named state. */
export interface Fixture {
	/** Its group and name, as the list shows them and the address names them: "rail/long names". */
	id: string;
	/** Draws the view, filling the window. */
	render(): ReactNode;
}

const registered = new Map<string, Fixture>();

/** Registers a fixture. Call it once per fixture, at a module's top level. */
export function defineFixture(fixture: Fixture): Fixture {
	registered.set(fixture.id, fixture);
	return fixture;
}

/** Every fixture, in the order registered. */
export function fixtures(): Fixture[] {
	return [...registered.values()];
}
