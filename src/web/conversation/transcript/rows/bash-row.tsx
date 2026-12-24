// The person's own command (`!`): a Terminal block with its output, the last lines while closed, then in one quiet
// line what came of it: its exit code when not 0, that it was canceled, that the model doesn't get it.

import { Button } from "@earendil-works/elanor-react";
import { createContext, memo, use } from "react";
import { useServer } from "../../../transport/server.ts";
import { useConversationPlace } from "../../conversation-place.ts";
import type { RowOf } from "../../model/rows.ts";
import { CodeBlock } from "../../tools/code-block.tsx";
import { messages } from "../messages.ts";
import { WorkingMark } from "../working-mark.tsx";
import styles from "./rows.module.css";

/** The command this page started, while it runs: its events carry only its output, and only a snapshot names it. */
export const OwnCommandContext = createContext<string | undefined>(undefined);

/** A command of the person's, running or over. */
export const BashRow = memo(function BashRow({ row }: { readonly row: RowOf<"bash"> }) {
	const server = useServer();
	const { session, conversation } = useConversationPlace();
	const own = use(OwnCommandContext);
	const command = row.command ?? (row.running ? own : undefined);
	const failed = row.exitCode !== undefined && row.exitCode !== 0;
	const notes = [
		row.cancelled ? messages.cancelled : undefined,
		row.excluded ? messages.notInContext : undefined,
		row.fullOutputPath === undefined ? undefined : messages.wholeOutput(row.fullOutputPath),
	].filter((note) => note !== undefined);
	return (
		<div className={styles.command}>
			<CodeBlock
				label={messages.terminal}
				code={row.output.replace(/^\n+/, "").trimEnd()}
				keep="end"
				prompt={command}
				copy={command === undefined ? undefined : `$ ${command}\n${row.output}`}
			/>
			{row.running || failed || notes.length > 0 ? (
				<p className={styles.commandNote}>
					{row.running ? (
						<>
							<WorkingMark working />
							{messages.running}
							<Button
								density="compact"
								hierarchy="tertiary"
								aria-label={messages.stopCommand}
								onClick={() => void server.call("session.abortBash", { session, conversation })}
							>
								{messages.stop}
							</Button>
						</>
					) : null}
					{failed ? <span data-semantic="negative">{messages.exitCode(row.exitCode!)}</span> : null}
					{notes.map((note) => (
						<span key={note}>{note}</span>
					))}
				</p>
			) : null}
		</div>
	);
});
