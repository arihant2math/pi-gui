// The footer's thinking level (from `PickLevel` of Pi Roam's plugins/providers/model-picker.tsx): Elanor's dropdown
// behind a ghost trigger, over the levels the session's model runs at, the one in use shown and checked. A pick
// changes this session's level only. Absent for a model that doesn't think.

import { Dropdown } from "@earendil-works/elanor-react";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { memo, useCallback } from "react";
import { errorText } from "../../../notices/notices.ts";
import { useServer } from "../../../transport/server.ts";
import { useFooterHost } from "../footer-host.ts";
import { defineFooterItem, type FooterItemProps } from "../footer-items.ts";
import { messages } from "../messages.ts";
import styles from "./model-item.module.css";
import { useReturnFocus } from "./return-focus.ts";

function ThinkingItem({ session, conversation, state }: FooterItemProps) {
	const server = useServer();
	const { thinkingLevel, thinkingLevels } = state.session;
	const pick = useCallback(
		(level: ThinkingLevel) =>
			server.call("session.setThinkingLevel", { session, conversation, level, persist: false }),
		[server, session, conversation],
	);
	// A model that doesn't think has "off" alone; before the session's host is up, none.
	if (thinkingLevels.length < 2) return null;
	return <PickLevel level={thinkingLevel} levels={thinkingLevels} onPick={pick} />;
}

/**
 * A chosen level's text: its name, and in a narrow composer (`model-item.module.css`) its short form where it has
 * one. The list and the trigger's name keep the full names.
 */
function LevelText({ level }: { level: ThinkingLevel }) {
	const short = messages.shortLevel(level);
	if (short === undefined) return messages.level(level);
	return (
		<>
			<span className={styles.levelFull}>{messages.level(level)}</span>
			<span className={styles.levelShort}>{short}</span>
		</>
	);
}

/** The level's trigger and list; `onPick` takes the pick. The level shown, picked again, changes nothing. */
export const PickLevel = memo(function PickLevel({
	level,
	levels,
	onPick,
}: {
	level: ThinkingLevel;
	levels: readonly ThinkingLevel[];
	onPick(level: ThinkingLevel): Promise<unknown>;
}) {
	const host = useFooterHost();
	const focus = useReturnFocus(host.focus);
	return (
		<Dropdown.Root
			onOpenChange={(open, details) => {
				if (!open) focus.closed(details.reason);
			}}
			onValueChange={(next: ThinkingLevel | null) => {
				if (next === null || next === level) return;
				onPick(next).then(
					() => focus.picked(messages.pickedLevel(next)),
					(error) => host.fail(messages.levelRefused(next, errorText(error))),
				);
			}}
			value={level}
		>
			<Dropdown.Trigger
				aria-label={messages.pickedLevel(level)}
				className={styles.thinking}
				data-thinking-picker=""
				density="compact"
				ref={focus.trigger}
				variant="ghost"
			>
				<Dropdown.Value>{(shown: ThinkingLevel) => <LevelText level={shown} />}</Dropdown.Value>
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup data-thinking-levels="" finalFocus={focus.finalFocus} ref={focus.popup}>
						<Dropdown.List>
							{levels.map((each) => (
								<Dropdown.Item data-thinking-level={each} key={each} value={each}>
									<Dropdown.ItemText>{messages.level(each)}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
});

defineFooterItem({ id: "thinking", side: "start", order: 20, component: ThinkingItem });
