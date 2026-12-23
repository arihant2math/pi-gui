// The Resources section's "System prompt" row: opens the system prompt an open session runs with, whole, in a sheet.
// It is read each time the sheet opens, since a reload or a changed file changes it.

import { useEffect, useState } from "react";
import { useServer } from "../../transport/server.ts";
import { LoadFailed, RowNote, ValueRow } from "../rows.tsx";
import { Sheet } from "../sheet.tsx";
import { messages } from "./messages.ts";
import styles from "./resources.module.css";

type Prompt = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; text: string };

/** A row that opens `session`'s system prompt. */
export function SystemPromptRow({ session }: { session: string }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<ValueRow label={messages.systemPrompt} onChoose={() => setOpen(true)} />
			<Sheet onClose={() => setOpen(false)} open={open} title={messages.systemPrompt}>
				{open ? <PromptText session={session} /> : null}
			</Sheet>
		</>
	);
}

function PromptText({ session }: { session: string }) {
	const server = useServer();
	const [prompt, setPrompt] = useState<Prompt>({ kind: "loading" });
	// Counts the readings: Retry asks for the next one.
	const [reading, setReading] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `reading` is what asks to read again.
	useEffect(() => {
		let gone = false;
		setPrompt({ kind: "loading" });
		server.call("session.systemPrompt", { session }).then(
			({ text }) => (gone ? undefined : setPrompt({ kind: "ready", text })),
			() => (gone ? undefined : setPrompt({ kind: "failed" })),
		);
		return () => {
			gone = true;
		};
	}, [server, session, reading]);
	switch (prompt.kind) {
		case "loading":
			return <RowNote>{messages.loading}</RowNote>;
		case "failed":
			return <LoadFailed onRetry={() => setReading(reading + 1)} text={messages.couldntLoadSystemPrompt} />;
		case "ready":
			return <pre className={styles.prompt}>{prompt.text}</pre>;
	}
}
