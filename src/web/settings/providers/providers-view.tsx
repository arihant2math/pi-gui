// The Providers section drawn over the providers: those signed in first, then the rest, by name; a search narrows
// both. A row says how its provider is signed in, in words, only where that says something, and has the one act
// that fits: Sign in, or, for a sign-in pi stores, Sign out… asked in place. A key that comes from the environment
// or from models.json can't be removed here; its row says where it comes from.

import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import type { ProviderInfo } from "../../../protocol/methods.ts";
import { searchWords } from "../../conversation/composer/footer/search.ts";
import { ConfirmPopover } from "../../kit/confirm-popover.tsx";
import { RowHeading, RowList, RowNote, SearchField, ValueRow } from "../rows.tsx";
import { messages } from "./messages.ts";
import styles from "./providers.module.css";

/** What the view takes: the providers, and what its acts do. */
export interface ProvidersViewProps {
	providers: readonly ProviderInfo[];
	onSignIn(provider: ProviderInfo): void;
	/** Removes the stored sign-in; a rejection's words show where it was asked. */
	onSignOut(provider: ProviderInfo): Promise<unknown>;
}

/** How `provider` is signed in, in words; nothing where it isn't and could be. */
export function signedInAs(provider: ProviderInfo): string | undefined {
	if (provider.stale) return messages.stale;
	switch (provider.auth) {
		case "oauth":
			return provider.subscription ? messages.subscription : messages.account;
		case "api_key":
			return messages.apiKey;
		case "environment":
			if (provider.source === "models.json") return messages.keyInModelsFile;
			return provider.source === undefined ? messages.keyFromOutside : messages.keyFrom(provider.source);
		case "none":
			return provider.methods.length === 0 ? messages.outsideOnly : undefined;
	}
}

/** The Providers section over its data (see the file's head). */
export function ProvidersView({ providers, onSignIn, onSignOut }: ProvidersViewProps) {
	const [query, setQuery] = useState("");
	const wanted = searchWords(query);
	const found = providers
		.filter((provider) => {
			const words = searchWords(`${provider.name} ${provider.id}`);
			return wanted.every((word) => words.some((each) => each.startsWith(word)));
		})
		.toSorted((a, b) => a.name.localeCompare(b.name));
	const signedIn = found.filter((provider) => provider.auth !== "none");
	const others = found.filter((provider) => provider.auth === "none");
	const row = (provider: ProviderInfo) => (
		<ValueRow
			control={<Acts onSignIn={onSignIn} onSignOut={onSignOut} provider={provider} />}
			description={signedInAs(provider)}
			key={provider.id}
			label={provider.name}
		/>
	);
	return (
		<>
			<SearchField onChange={setQuery} placeholder={messages.search} value={query} />
			{found.length === 0 ? <RowNote>{messages.noneFound}</RowNote> : null}
			{signedIn.length === 0 ? null : (
				<>
					<RowHeading>{messages.signedIn}</RowHeading>
					<RowList>{signedIn.map(row)}</RowList>
				</>
			)}
			{others.length === 0 ? null : (
				<>
					<RowHeading>{messages.notSignedIn}</RowHeading>
					<RowList>{others.map(row)}</RowList>
				</>
			)}
		</>
	);
}

/** A provider's acts: Sign out… for a sign-in pi stores (and Sign in again where it stopped working), else Sign in. */
function Acts({ provider, onSignIn, onSignOut }: { provider: ProviderInfo } & Omit<ProvidersViewProps, "providers">) {
	const stored = provider.auth === "oauth" || provider.auth === "api_key";
	const key = provider.auth === "api_key";
	return (
		<span className={styles.acts} data-provider={provider.id}>
			{provider.methods.length === 0 || (stored && !provider.stale) ? null : (
				<Button density="compact" hierarchy={stored ? "secondary" : "tertiary"} onClick={() => onSignIn(provider)}>
					{stored ? messages.signInAgain : messages.signIn}
				</Button>
			)}
			{!stored ? null : (
				<ConfirmPopover
					act={key ? messages.removeKeyAct : messages.signOutAct}
					onConfirm={() => onSignOut(provider)}
					text={key ? messages.removeKeyText : messages.signOutText}
					title={key ? messages.removeKeyOf(provider.name) : messages.signOutOf(provider.name)}
					trigger={
						<Button density="compact" hierarchy="tertiary">
							{key ? messages.removeKey : messages.signOut}
						</Button>
					}
				/>
			)}
		</span>
	);
}
