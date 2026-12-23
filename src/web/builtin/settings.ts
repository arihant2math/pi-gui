// pi's commands that open a part of Settings: `/settings`, `/login`, `/logout`, `/scoped-models`, `/hotkeys`,
// `/trust` and `/changelog`. Each goes to the section that does what pi's own view of that name does.

import { KeyboardIcon } from "@earendil-works/elanor-icons-react/keyboard";
import { LoginIcon } from "@earendil-works/elanor-icons-react/login";
import { LogoutIcon } from "@earendil-works/elanor-icons-react/logout";
import { useEffect } from "react";
import type { ProviderInfo } from "../../protocol/methods.ts";
import { hrefOf } from "../app/router.ts";
import { defineCommand } from "../commands/commands.ts";
import { openChangelog } from "../settings/pi/changelog.tsx";
import { useSignInLink } from "../settings/providers/wanted.ts";
import { TrustFolder } from "../trust/commands.tsx";
import { definePageBuiltin } from "./builtin.ts";
import { messages } from "./messages.ts";
import { runDeclared } from "./other-commands.ts";
import type { PageWorld } from "./world.ts";

/** Opens the settings section `id` over the screen showing. */
function section(id: string): (world: PageWorld) => void {
	return ({ router }) => router.go(hrefOf(router.place().route, id));
}

definePageBuiltin({
	slash: { name: "settings", description: messages.settingsSlash },
	run: section("pi"),
});

/** The Providers section's own way in, which takes the provider a sign-in is wanted for; set while the page shows. */
let signIn: ((provider?: string) => void) | undefined;

function SignInLink() {
	const link = useSignInLink();
	useEffect(() => {
		signIn = link;
		return () => {
			signIn = undefined;
		};
	});
	return null;
}

/** The providers pi knows, as far as they were read: `/login` completes from them, and reads them again as it does. */
let providers: readonly ProviderInfo[] = [];

definePageBuiltin({
	command: defineCommand({
		id: "sign-in",
		title: messages.signIn,
		icon: LoginIcon,
		searchTerms: ["Login", "API key"],
	}),
	slash: {
		name: "login",
		description: messages.signInSlash,
		argumentHint: "[provider]",
		complete: (prefix, { server }) => {
			server.call("global.providers", null).then(
				(listed) => {
					providers = listed;
				},
				// Without them there is nothing to complete; the section lists what it can.
				() => {},
			);
			return providers
				.filter(({ id, name }) => `${id} ${name}`.toLowerCase().includes(prefix.toLowerCase()))
				.map(({ id, name, auth }) => ({
					value: id,
					description: auth === "none" ? name : messages.signedIn(name),
				}));
		},
	},
	view: SignInLink,
	run: (world, args) => (signIn === undefined ? section("providers")(world) : signIn(args || undefined)),
});

definePageBuiltin({
	command: defineCommand({ id: "sign-out", title: messages.signOut, icon: LogoutIcon, searchTerms: ["Logout"] }),
	slash: { name: "logout", description: messages.signOutSlash },
	run: section("providers"),
});

definePageBuiltin({
	command: defineCommand({ id: "scoped-models", title: messages.scopedModels, searchTerms: ["Scoped models"] }),
	slash: { name: "scoped-models", description: messages.scopedModelsSlash },
	run: section("models"),
});

definePageBuiltin({
	command: defineCommand({ id: "hotkeys", title: messages.shortcuts, icon: KeyboardIcon, searchTerms: ["Hotkeys"] }),
	slash: { name: "hotkeys", description: messages.shortcutsSlash },
	run: section("keys"),
});

definePageBuiltin({
	slash: { name: "trust", description: messages.trustSlash },
	run: (world) => {
		// Its page of the command menu, where a session shows; else what the folder loads, which says whether it is trusted.
		if (!runDeclared(TrustFolder)) section("resources")(world);
	},
});

definePageBuiltin({
	slash: { name: "changelog", description: messages.changelogSlash },
	run: openChangelog,
});
