// The providers pi knows and how each is signed in (`global.providers`), read while the Providers section shows and
// again when a sign-in changes.

import { useCallback, useEffect, useState } from "react";
import type { ProviderInfo } from "../../../protocol/methods.ts";
import { useServer } from "../../transport/server.ts";

/** The providers: on their way, not to be had (with a way to ask again), or here. */
export type Providers =
	| { kind: "loading" }
	| { kind: "failed"; retry: () => void }
	| { kind: "ready"; providers: readonly ProviderInfo[] };

/** The providers, followed while this component shows. What was read stays while it is read again. */
export function useProviders(): Providers {
	const server = useServer();
	const [providers, setProviders] = useState<readonly ProviderInfo[] | "loading" | "failed">("loading");
	const read = useCallback(
		() =>
			server.call("global.providers", null).then(setProviders, () => {
				setProviders((now) => (typeof now === "string" ? "failed" : now));
			}),
		[server],
	);
	useEffect(() => {
		void read();
		return server.on("global.changed", ({ what }) => {
			if (what === "auth" || what === "models") void read();
		});
	}, [server, read]);
	if (providers === "loading") return { kind: "loading" };
	if (providers !== "failed") return { kind: "ready", providers };
	return {
		kind: "failed",
		retry: () => {
			setProviders("loading");
			void read();
		},
	};
}
