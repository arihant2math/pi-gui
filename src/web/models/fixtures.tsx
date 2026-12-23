// What a session shows where a sign-in is what's missing: a session without a model while no provider is signed in,
// an answer that failed because the sign-in expired, and a folder that isn't trusted. Each offers the way on: Sign
// in opens the Providers section, the footer's word the trust page.

import { App } from "../app/app.tsx";
import { assistant, clock, entries, snapshot, system, user } from "../conversation/fixtures/build.ts";
import type { Answers } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { BASE } from "../rail/fixtures.tsx";
import { INFO, MODELS, PROVIDERS } from "./fixture-data.ts";

const t = clock();

const EXPIRED = snapshot(
	"expired",
	entries(
		system(t(0)),
		user(t(0), "Why did search get slower last week?"),
		assistant(t(1), [], {
			stopReason: "error",
			errorMessage:
				"Authentication failed for \"anthropic\". Credentials may have expired or network is unavailable. Run '/login anthropic' to re-authenticate.",
		}),
	),
);

const NO_MODEL = snapshot("nobody", [], { model: undefined, thinkingLevel: "off", thinkingLevels: ["off"] });
const UNTRUSTED = snapshot("untrusted", [], { projectTrusted: false });

function session(id: string, shown: typeof EXPIRED, more: Answers = {}) {
	defineFixture({
		id: `models/${id}`,
		render: () => (
			<FixtureWorld
				answers={{
					...BASE,
					"global.info": () => INFO,
					"global.models": () => MODELS,
					"global.providers": () => PROVIDERS,
					"sessions.list": () => [],
					"sessions.open": () => shown,
					"sessions.close": () => null,
					...more,
				}}
				href={`/s/${shown.sessionId}`}
			>
				<App />
			</FixtureWorld>
		),
	});
}

session("an expired sign-in", EXPIRED);
session("no provider signed in", NO_MODEL, {
	"global.models": () => MODELS.map((model) => ({ ...model, available: false })),
	"global.providers": () => PROVIDERS.map((provider) => ({ ...provider, auth: "none" as const, stale: false })),
});
session("no model chosen", NO_MODEL);
session("a folder not trusted", UNTRUSTED);
