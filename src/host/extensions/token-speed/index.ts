// Tokens per second: how fast each answer of the model is written, measured where its stream arrives. While an
// answer streams the page gets the rate of the last second, a few times a second; when it ends, the answer's own
// figures. After pi-token-speed, which measures a whole run; here every answer is measured alone, so the time tools
// take between two answers is never streaming time.

import type { ExtensionFactory } from "@earendil-works/pi-coding-agent";
import type { Feature, HostContext } from "../../feature.ts";
import { SlidingWindow } from "./window.ts";

/** The stretch the live rate is taken over, in milliseconds. */
const WINDOW = 1000;
/** The page is told the live rate this often at most, in milliseconds. */
const REPORT_EVERY = 250;
/** An answer that streamed for less than this, in milliseconds, came in one piece: it has no rate. */
const SHORTEST_STREAM = 100;

/** About how many tokens a piece of text is, until the provider counts them: its words and marks. */
function estimate(text: string): number {
	return text.match(/\w+|[^\s\w]/g)?.length ?? 0;
}

/** The answer being streamed. */
interface Stream {
	/** When its first token came. */
	startedAt: number;
	firstTokenMs: number;
	/** The tokens counted so far. */
	tokens: number;
	/** The provider's own count of them at the last piece. */
	provider: number;
	window: SlidingWindow;
	reportedAt: number;
}

const extension =
	(host: HostContext): ExtensionFactory =>
	(pi) => {
		let requestedAt = performance.now();
		let stream: Stream | undefined;

		pi.on("session_start", () => {
			stream = undefined;
			host.patchState({ speed: { live: undefined, last: undefined } });
		});

		// A turn is one request. The moment its body leaves is closer, where the provider's adapter tells it.
		pi.on("turn_start", () => {
			requestedAt = performance.now();
		});
		pi.on("before_provider_request", () => {
			requestedAt = performance.now();
		});

		pi.on("message_update", ({ message, assistantMessageEvent: delta }) => {
			if (message.role !== "assistant") return;
			if (delta.type !== "text_delta" && delta.type !== "thinking_delta" && delta.type !== "toolcall_delta") return;
			const now = performance.now();
			const provider = message.usage.output;
			stream ??= {
				startedAt: now,
				firstTokenMs: now - requestedAt,
				tokens: 0,
				provider,
				window: new SlidingWindow(WINDOW),
				reportedAt: now,
			};
			// By the provider's own count where it grows as the answer streams, else by an estimate from the text.
			const tokens = provider > stream.provider ? provider - stream.provider : estimate(delta.delta);
			stream.provider = provider;
			stream.tokens += tokens;
			stream.window.record(tokens, now);
			if (now - stream.reportedAt < REPORT_EVERY) return;
			stream.reportedAt = now;
			host.patchState({ speed: { ...host.state.speed, live: Math.round(stream.window.rate(now)) } });
		});

		pi.on("message_end", ({ message }) => {
			if (message.role !== "assistant") return;
			if (!stream) {
				// Nothing of it streamed, so nothing was measured; the figures of the answer before it aren't its own.
				host.patchState({ speed: { live: undefined, last: undefined } });
				return;
			}
			const { startedAt, firstTokenMs, tokens } = stream;
			stream = undefined;
			const seconds = (performance.now() - startedAt) / 1000;
			// A stopped or failed answer's usage is not what it wrote: none, or the token or two Anthropic reports at its
			// start. What was counted as it streamed stands in, as it does where a provider reports no usage at all.
			const cutShort = message.stopReason === "aborted" || message.stopReason === "error";
			const outputTokens = (!cutShort && message.usage.output) || tokens;
			const measured = seconds * 1000 >= SHORTEST_STREAM && outputTokens > 0;
			host.patchState({
				speed: {
					live: undefined,
					last: {
						tokensPerSecond: measured ? outputTokens / seconds : undefined,
						outputTokens,
						seconds: measured ? seconds : undefined,
						firstTokenMs,
					},
				},
			});
		});
	};

/** The tokens per second feature. */
export const tokenSpeed: Feature = { name: "token-speed", title: "Speed", extension };
