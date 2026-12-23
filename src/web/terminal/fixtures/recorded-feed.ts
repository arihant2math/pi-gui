// A terminal's feed for the fixtures: what a program wrote, recorded, and a shell that only echoes what is typed.

import type { TerminalFeed } from "../terminal.tsx";

/** A feed that answers `written`, then echoes each key typed back as a shell at a prompt would. */
export function recordedFeed(written: string): TerminalFeed {
	const followers = new Set<(data: string) => void>();
	return {
		replay: async () => written,
		subscribe: (onData) => {
			followers.add(onData);
			return () => followers.delete(onData);
		},
		write: (data) => {
			const echo = data.replaceAll("\r", "\r\n$ ").replaceAll("\x7f", "\b \b");
			for (const follower of followers) follower(echo);
		},
		resize: () => {},
	};
}
