// The Providers section's one sign-in: the sheet's state, moved on by the steps the server relays, and the acts the
// sheet has. A sheet closed while its sign-in goes on gives the sign-in up.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProviderInfo } from "../../../protocol/methods.ts";
import { errorText } from "../../notices/notices.ts";
import { useServer } from "../../transport/server.ts";
import { answered, type SignIn, STARTED, stepped } from "./sign-in.ts";

/** A way to sign in to a provider. */
export type Method = ProviderInfo["methods"][number];

/** The sheet's state: whose sign-in, how, and how far it is. Without a `flow` the way to sign in is being chosen. */
export interface SignInState {
	provider: ProviderInfo;
	method: Method | undefined;
	flow: SignIn | undefined;
	/** Whether the page to sign in on opened by itself; a browser may refuse a tab the person didn't ask for. */
	pageOpened: boolean;
}

/** The sheet's state and its acts. */
export interface SignInControl {
	state: SignInState | undefined;
	/** Open the sheet for a provider: on its ways to sign in where it has several, else on the sign-in itself. */
	open(provider: ProviderInfo, choose?: boolean): void;
	start(provider: ProviderInfo, method: Method): void;
	answer(id: string, value: string): void;
	/** Close the sheet; a sign-in still going on is given up. */
	close(): void;
}

/** The sign-in of the section. `openPage` opens the page a provider signs in on in a new tab, and answers whether it did. */
export function useSignIn(openPage: (url: string) => boolean): SignInControl {
	const server = useServer();
	const [state, setState] = useState<SignInState>();
	/** The sign-in the sheet follows: its number among those started here, and the server's id once known. */
	const following = useRef<{ started: number; flow: string | undefined }>({ started: 0, flow: undefined });

	useEffect(
		() =>
			server.on("global.login", ({ flow, event }) => {
				if (flow !== following.current.flow) return;
				const pageOpened = event.type === "auth_url" ? openPage(event.url) : undefined;
				if (event.type === "done") following.current.flow = undefined;
				setState((now) =>
					now?.flow === undefined
						? now
						: { ...now, flow: stepped(now.flow, event), pageOpened: pageOpened ?? now.pageOpened },
				);
			}),
		[server, openPage],
	);

	const giveUp = useCallback(() => {
		const { flow } = following.current;
		following.current = { started: following.current.started + 1, flow: undefined };
		// The sheet is closed: a failure to say so has nowhere to show, and the server drops the sign-in with the page.
		if (flow !== undefined) server.call("global.loginCancel", { flow }).catch(() => {});
	}, [server]);
	// The section left while a sign-in went on: nobody is there to answer it.
	useEffect(() => giveUp, [giveUp]);

	const fail = useCallback(
		(error: unknown) =>
			setState((now) =>
				now?.flow === undefined
					? now
					: { ...now, flow: { ...now.flow, phase: "failed", prompts: [], error: errorText(error) } },
			),
		[],
	);

	const start = useCallback(
		(provider: ProviderInfo, method: Method) => {
			giveUp();
			const { started } = following.current;
			setState({ provider, method, flow: STARTED, pageOpened: false });
			server.call("global.login", { provider: provider.id, method }).then(({ flow }) => {
				if (following.current.started === started) following.current.flow = flow;
				// The sheet closed, or began another, before this one had its id.
				else server.call("global.loginCancel", { flow }).catch(() => {});
			}, fail);
		},
		[server, giveUp, fail],
	);
	const open = useCallback(
		(provider: ProviderInfo, choose = false) => {
			const [only, ...others] = provider.methods;
			if (only !== undefined && others.length === 0 && !choose) start(provider, only);
			else setState({ provider, method: undefined, flow: undefined, pageOpened: false });
		},
		[start],
	);

	return {
		state,
		start,
		open,
		answer: (id, value) => {
			const { flow } = following.current;
			if (flow === undefined) return;
			setState((now) => (now?.flow === undefined ? now : { ...now, flow: answered(now.flow, id) }));
			server.call("global.loginRespond", { flow, id, response: { kind: "value", value } }).catch(fail);
		},
		close: () => {
			giveUp();
			setState(undefined);
		},
	};
}
