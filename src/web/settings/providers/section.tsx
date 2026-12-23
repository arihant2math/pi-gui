// The Providers section of the settings modal: pi's `/login` and `/logout`. The providers pi knows with how each is
// signed in, a sign-in as a sheet over the section, and sign-out for the sign-ins pi stores.

import { KeyIcon } from "@earendil-works/elanor-icons-react/key";
import { useEffect, useRef } from "react";
import { shortPath, useInfo } from "../../stores/info.ts";
import { useServer } from "../../transport/server.ts";
import { LoadFailed, RowNote } from "../rows.tsx";
import { defineSettingsSection } from "../sections.ts";
import { messages } from "./messages.ts";
import { useProviders } from "./providers.ts";
import { ProvidersView } from "./providers-view.tsx";
import { SignInSheet } from "./sign-in-sheet.tsx";
import { useSignIn } from "./use-sign-in.ts";
import { takeWanted } from "./wanted.ts";

/** Opens the page a provider signs in on in a new tab of the browser; answers whether the browser let it. */
function openPage(url: string): boolean {
	const tab = window.open(url, "_blank");
	// The page gets no handle on this one, as with `noopener`, which would also hide whether the tab opened.
	if (tab !== null) tab.opener = null;
	return tab !== null;
}

function Providers() {
	const server = useServer();
	const info = useInfo();
	const providers = useProviders();
	const signIn = useSignIn(openPage);
	// A sign-in asked for elsewhere on the page (a conversation's failure): offered once its provider is listed.
	const wanted = useRef(takeWanted());
	const listed = providers.kind === "ready" ? providers.providers : undefined;
	const { open } = signIn;
	useEffect(() => {
		const provider = listed?.find(({ id }) => id === wanted.current);
		if (provider === undefined) return;
		wanted.current = undefined;
		// On its ways to sign in: nothing starts before the person chose one here.
		open(provider, true);
	}, [listed, open]);

	if (providers.kind === "loading") return <RowNote>{messages.loading}</RowNote>;
	if (providers.kind === "failed") return <LoadFailed onRetry={providers.retry} text={messages.couldntLoad} />;
	return (
		<>
			<ProvidersView
				onSignIn={(provider) => signIn.open(provider)}
				onSignOut={(provider) => server.call("global.logout", { provider: provider.id })}
				providers={providers.providers}
			/>
			<SignInSheet
				authFile={info === undefined ? undefined : shortPath(`${info.agentDir}/auth.json`, info.home)}
				control={signIn}
			/>
		</>
	);
}

defineSettingsSection({ id: "providers", title: messages.title, icon: KeyIcon, component: Providers });
