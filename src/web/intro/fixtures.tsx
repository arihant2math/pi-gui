// The intro's fixtures: playing over the start screen, to which it hands over (load the fixture again to see it
// again), and its last frame, the lockup whole on the cover.

import { useState } from "react";
import { App } from "../app/app.tsx";
import { defineFixture } from "../fixtures/fixtures.ts";
import { fewProjects } from "../fixtures/sessions.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { BASE } from "../rail/fixtures.tsx";
import { Lockup } from "./lockup.tsx";
import { PI_LETTERS } from "./pi-lettering.ts";
import styles from "./start-intro.module.css";
import { IntroCover } from "./start-intro.tsx";

function Playing() {
	const [covered, setCovered] = useState(true);
	return (
		<FixtureWorld answers={{ ...BASE, "sessions.list": () => fewProjects() }} href="/?folder=/Users/ann/code/webshop">
			<App />
			{covered ? <IntroCover onGone={() => setCovered(false)} /> : null}
		</FixtureWorld>
	);
}

defineFixture({ id: "intro/playing", render: () => <Playing /> });

defineFixture({
	id: "intro/last frame",
	render: () => (
		<div className={styles.cover} data-intro-letters={PI_LETTERS.length} data-intro-symbol="">
			<div className={styles.place}>
				<Lockup />
			</div>
		</div>
	),
});
