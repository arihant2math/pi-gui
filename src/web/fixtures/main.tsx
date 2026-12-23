// The fixture page: lists the named states and draws a chosen view over a chosen state, without a server. The list
// is at `/fixtures.html`; `?show=<id>` draws one alone, filling the window, so it can be looked at at any width.

import "../page.css";
import "./all.ts";
import { Heading, Link, Text } from "@earendil-works/elanor-react";
import { createRoot } from "react-dom/client";
import { Providers } from "../app/providers.tsx";
import { fixtures } from "./fixtures.ts";
import styles from "./main.module.css";
import { messages } from "./messages.ts";

function FixtureList() {
	const groups = Map.groupBy(fixtures(), (fixture) => fixture.id.split("/")[0] ?? "");
	return (
		<main className={styles.list}>
			<Heading level={1} size={4}>
				{messages.title}
			</Heading>
			{[...groups].map(([group, members]) => (
				<section className={styles.group} key={group}>
					<Heading level={2} size={6}>
						{group}
					</Heading>
					<ul>
						{members.map((fixture) => (
							<li key={fixture.id}>
								<Link href={`?show=${encodeURIComponent(fixture.id)}`}>
									{fixture.id.slice(group.length + 1)}
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}
		</main>
	);
}

function Page() {
	const shown = new URLSearchParams(location.search).get("show");
	if (shown === null) return <FixtureList />;
	const fixture = fixtures().find((each) => each.id === shown);
	if (fixture !== undefined) return fixture.render();
	return (
		<main className={styles.list}>
			<Text>{messages.notFound(shown)}</Text>
			<Link href="?">{messages.all}</Link>
		</main>
	);
}

createRoot(document.getElementById("root")!).render(
	<Providers>
		<Page />
	</Providers>,
);
