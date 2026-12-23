// Send and Stop, one button in one place (after `SendOrStop` of Pi Roam's plugins/transcript/composer.tsx): Stop
// while something goes on and nothing is written or attached, so a press meant for Stop never sends; else Send.

import { Composer } from "@earendil-works/elanor-react";
import { messages } from "./messages.ts";
import { SendMenu } from "./send-menu.tsx";
import type { Behavior } from "./sending.ts";

/** Stop while `stop` is given and nothing is written or attached, else Send: with its menu given `sendAs`. */
export function SendOrStop({
	stop,
	sendAs,
	menu,
	attached,
	blocked,
}: {
	readonly stop: (() => void) | undefined;
	readonly sendAs: ((how: Behavior) => void) | undefined;
	/** A run goes on: Send's menu opens. */
	readonly menu: boolean;
	/** Pictures are attached: something to send without a word written. */
	readonly attached: boolean;
	/** Nothing can be sent now. */
	readonly blocked: boolean;
}) {
	const { empty } = Composer.useStatus();
	const nothing = empty && !attached;
	if (stop !== undefined && nothing) {
		// Stop owns the focus handoff but fixes its hierarchy to primary. Give its button Send's hierarchy instead.
		return (
			<Composer.Stop
				aria-label={messages.stop}
				data-composer-stop=""
				key="stop"
				onClick={stop}
				render={<button data-hierarchy="tertiary" type="button" />}
				semantic="information"
			/>
		);
	}
	const disabled = nothing || blocked;
	return sendAs === undefined ? (
		<Composer.Submit aria-label={messages.send} data-composer-send="" disabled={disabled} key="send" />
	) : (
		<SendMenu disabled={disabled} key="send" menu={menu} sendAs={sendAs} />
	);
}
