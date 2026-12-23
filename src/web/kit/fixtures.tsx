// The kit's fixtures: the parts every area uses, each drawn alone.

import { Button } from "@earendil-works/elanor-react";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { ConfirmPopover } from "./confirm-popover.tsx";
import { ErrorLine } from "./error-line.tsx";
import styles from "./fixtures.module.css";
import { TimeAgo } from "./time-ago.ts";

defineFixture({
	id: "kit/small parts",
	render: () => (
		<FixtureWorld>
			<div className={styles.column}>
				<ErrorLine text="Couldn't rename the session. Try again." />
				<p className={styles.times}>
					{[20_000, 3 * 60_000, 5 * 3_600_000, 3 * 86_400_000, 40 * 86_400_000, 800 * 86_400_000].map((ago) => (
						<TimeAgo at={Date.now() - ago} key={ago} />
					))}
				</p>
				<ConfirmPopover
					act="Delete"
					onConfirm={() =>
						new Promise((_, reject) => setTimeout(() => reject(new Error("The file is in use.")), 400))
					}
					text="Its file goes too. This can't be undone."
					title="Delete “Fix the parser”?"
					trigger={<Button hierarchy="secondary">Delete…</Button>}
				/>
			</div>
		</FixtureWorld>
	),
});
