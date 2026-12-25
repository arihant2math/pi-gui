// The requests' fixtures: each kind of request waiting over a stand-in session, several waiting at once, one that
// closes soon, one with notices above it, and an answer the server refuses. An answer sent takes its request away, as
// the host's does.

import { useEffect, useState } from "react";
import type { UiRequest } from "../../protocol/session.ts";
import { fails } from "../fixtures/fake-server.ts";
import { defineFixture } from "../fixtures/fixtures.ts";
import { FixtureWorld } from "../fixtures/world.tsx";
import { notify } from "../notices/notices.ts";
import type { PendingRequest } from "../stores/open-sessions.ts";
import styles from "./fixtures.module.css";
import { Requests } from "./requests.tsx";

const TRUST: UiRequest = {
	id: "trust",
	timeoutAt: undefined,
	kind: "select",
	title: "Trust this folder?",
	options: ["trust", "trustParent", "trustOnce", "distrust", "distrustOnce"],
	trust: { folder: "/Users/ada/work/api", parent: "/Users/ada/work" },
};

const MERGE: UiRequest = {
	id: "merge",
	timeoutAt: undefined,
	kind: "select",
	title: "Merge ada/parser-recovery how?",
	options: ["Squash and merge", "Rebase and merge", "Merge commit"],
};

const BRANCH: UiRequest = {
	id: "branch",
	timeoutAt: undefined,
	kind: "select",
	title: "Rebase onto which branch?",
	options: [
		"main",
		"release/2.4",
		"release/2.3",
		"ada/parser-recovery",
		"ada/streaming-tokens",
		"grace/fix-flaky-upload-test",
		"grace/migrations-0042-add-audit-log-and-backfill-the-actor-column-for-existing-rows",
		"linus/bench-allocator",
		"linus/remove-legacy-config",
		"renovate/esbuild-0.25",
		"renovate/typescript-5.9",
		"spike/wasm-tokenizer",
		"spike/sqlite-index",
		"wip/tree-view",
	],
};

const REMOVE: UiRequest = {
	id: "remove",
	timeoutAt: undefined,
	kind: "confirm",
	title: "Allow rm -rf build/?",
	message: "The command deletes 214 files under /Users/ada/work/api/build.",
};

const TAG: UiRequest = {
	id: "tag",
	timeoutAt: undefined,
	kind: "input",
	title: "Name the release tag",
	placeholder: "v2.4.0",
	secret: false,
};

const TOKEN: UiRequest = {
	id: "token",
	timeoutAt: undefined,
	kind: "input",
	title: "GitHub token for ada/api",
	placeholder: undefined,
	secret: true,
};

const COMMIT: UiRequest = {
	id: "commit",
	timeoutAt: undefined,
	kind: "editor",
	title: "Edit the commit message",
	prefill: [
		"Recover from unterminated strings in the parser",
		"",
		"The tokenizer stopped at the first unterminated string and dropped",
		"the rest of the file. It now closes the string at the line's end,",
		"reports one error, and goes on.",
		"",
		"Fixes #482",
	].join("\n"),
};

const MIGRATION: UiRequest = {
	id: "migration",
	timeoutAt: undefined,
	kind: "form",
	title: "Where should the migration run?",
	reason:
		"Migration 0042 adds the audit_log table. Staging and production have different data, so I'd rather not guess.",
	questions: [
		{
			id: "database",
			kind: "choice",
			question: "Which database?",
			options: [
				{ label: "Staging", description: "api-staging, restored from last night's backup" },
				{ label: "Production", description: "api-prod, 38 GB" },
			],
			multiple: false,
			allowOther: true,
		},
		{
			id: "steps",
			kind: "choice",
			question: "What should run after it?",
			options: [
				{ label: "Backfill the actor column", description: undefined },
				{ label: "Rebuild the indexes", description: undefined },
				{ label: "The smoke tests", description: undefined },
			],
			multiple: true,
			allowOther: false,
		},
		{ id: "ticket", kind: "text", question: "Ticket", placeholder: "OPS-1234", multiline: false },
		{ id: "why", kind: "text", question: "Why now?", placeholder: undefined, multiline: true },
	],
};

/** A stand-in session's area with `waiting` over it; a sent answer takes its request away, or is refused with `refusal`. */
function Session({ waiting, refusal }: { waiting: readonly UiRequest[]; refusal?: string }) {
	const [requests, setRequests] = useState<readonly PendingRequest[]>(() =>
		waiting.map((request) => ({ conversation: "main", request })),
	);
	const answered = ({ id }: { id: string }) => {
		setRequests((now) => now.filter((each) => each.request.id !== id));
		return null;
	};
	return (
		<FixtureWorld answers={{ "session.uiRespond": refusal === undefined ? answered : fails(refusal) }}>
			<div className={styles.session}>
				<div className={styles.conversation}>
					<p>Run the migration and tidy the build folder before the release.</p>
					<p>
						I read the migrations folder and the release checklist. Migration 0042 is the only one that hasn't
						run. The build folder holds output from three older toolchains.
					</p>
					<p>Before I go on I need a few things from you.</p>
				</div>
				<Requests requests={requests} session="fixture" />
			</div>
		</FixtureWorld>
	);
}

/** What an extension says before it asks. */
function Said() {
	useEffect(() => {
		notify("info", "Checked 214 files under build/");
		notify("warning", "3 of them are not ignored by git");
	}, []);
	return null;
}

/** A long error an extension threw before another asks. */
function Threw() {
	useEffect(() => {
		notify("error", `Provider said: ${"no route to the model, ".repeat(60)}`, { detail: "review.ts (agent_end)" });
	}, []);
	return null;
}

defineFixture({ id: "requests/select", render: () => <Session waiting={[MERGE]} /> });
defineFixture({ id: "requests/trust", render: () => <Session waiting={[TRUST]} /> });
defineFixture({ id: "requests/select many options", render: () => <Session waiting={[BRANCH]} /> });
defineFixture({ id: "requests/confirm", render: () => <Session waiting={[REMOVE]} /> });
defineFixture({ id: "requests/input", render: () => <Session waiting={[TAG]} /> });
defineFixture({ id: "requests/input secret", render: () => <Session waiting={[TOKEN]} /> });
defineFixture({ id: "requests/editor", render: () => <Session waiting={[COMMIT]} /> });
defineFixture({ id: "requests/form", render: () => <Session waiting={[MIGRATION]} /> });
defineFixture({ id: "requests/stacked", render: () => <Session waiting={[REMOVE, TAG, MIGRATION]} /> });
defineFixture({
	id: "requests/timeout",
	render: () => <Session waiting={[{ ...REMOVE, timeoutAt: Date.now() + 25_000 }]} />,
});
defineFixture({
	id: "requests/notices",
	render: () => (
		<>
			<Session waiting={[REMOVE, MIGRATION]} />
			<Said />
		</>
	),
});
defineFixture({
	id: "requests/notices long error",
	render: () => (
		<>
			<Session waiting={[REMOVE]} />
			<Threw />
		</>
	),
});
defineFixture({
	id: "requests/failed answer",
	render: () => <Session refusal="That question is no longer open." waiting={[REMOVE]} />,
});
