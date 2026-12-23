// One long answer with everything Markdown draws: headings, lists, a table, code in two languages, inline code, a
// quote, a link, inline and block math, and a Mermaid diagram.

import { assistant, clock, entries, snapshot, system, text, thinking, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock();

const answer = `Use a **token bucket** per customer, kept in Redis. It allows short bursts (a customer double-clicking "Pay") and still caps the sustained rate, which a fixed window can't do.

## How it works

Each customer has a bucket that holds up to $b$ tokens and refills at $r$ tokens per second. A request takes one token; with none left it gets \`429 Too Many Requests\`. The number of tokens at time $t$, last updated at $t_0$, is

$$
\\text{tokens}(t) = \\min\\bigl(b,\\ \\text{tokens}(t_0) + r \\cdot (t - t_0)\\bigr)
$$

so nothing has to run in the background: the bucket is brought up to date when a request reads it.

\`\`\`mermaid
sequenceDiagram
    participant C as Browser
    participant A as Checkout API
    participant R as Redis
    C->>A: POST /checkout
    A->>R: EVALSHA take(customer, now)
    alt a token is left
        R-->>A: 1
        A-->>C: 201 Created
    else the bucket is empty
        R-->>A: 0
        A-->>C: 429, Retry-After
    end
\`\`\`

## The alternatives

| Algorithm | Bursts | Memory per customer | Weakness |
| :-- | :-- | --: | :-- |
| Fixed window | Up to twice the limit at a window's edge | 1 counter | Uneven |
| Sliding log | None | 1 entry per request | Grows with traffic |
| Sliding window counter | Small | 2 counters | Approximate |
| Token bucket | Up to $b$ | 2 numbers | Two settings to choose |

## The middleware

\`\`\`ts
import type { Request, Response, NextFunction } from "express";
import { redis, takeToken } from "../redis.ts";

const BURST = 10;
const PER_SECOND = 2;

export async function rateLimit(request: Request, response: Response, next: NextFunction) {
	const key = \`bucket:\${request.customerId}\`;
	const allowed = await redis.evalsha(takeToken, 1, key, BURST, PER_SECOND, Date.now());
	if (allowed === 1) return next();
	response.set("Retry-After", String(Math.ceil(1 / PER_SECOND))).sendStatus(429);
}
\`\`\`

The read and the write have to be one step, or two requests at once both take the last token. That is what the script is for:

\`\`\`lua
local tokens = tonumber(redis.call("HGET", KEYS[1], "tokens") or ARGV[1])
local at = tonumber(redis.call("HGET", KEYS[1], "at") or ARGV[3])
tokens = math.min(tonumber(ARGV[1]), tokens + (ARGV[3] - at) / 1000 * ARGV[2])
if tokens < 1 then return 0 end
redis.call("HSET", KEYS[1], "tokens", tokens - 1, "at", ARGV[3])
redis.call("PEXPIRE", KEYS[1], 60000)
return 1
\`\`\`

## What to choose

1. Start with $b = 10$ and $r = 2$. A customer who empties the bucket waits $1/r = 0.5$ seconds for the next request.
2. Limit by customer id when signed in and by IP address otherwise.
3. Leave webhooks from the payment provider out:
   - they come from a few addresses,
   - and a dropped webhook is an unpaid order.

> \`express-rate-limit\` with its Redis store does a sliding window counter out of the box. If you'd rather not own the script, that is close enough for a checkout.

Stripe wrote up why they use the same design in [Scaling your API with rate limiters](https://stripe.com/blog/rate-limiters).`;

/** One long answer. */
export const longAnswer: ConversationFixture = {
	id: "long-answer",
	title: "A long answer",
	snapshot: snapshot(
		"long-answer",
		entries(
			system(t(0)),
			user(t(0), "How should we rate-limit the checkout API? Bots are hammering POST /checkout."),
			assistant(t(1), [
				thinking(
					"They want a recommendation, not a survey. Token bucket in Redis is the usual answer for an API with bursts; I'll explain it, compare it briefly, and give code they can paste.",
				),
				text(answer),
			]),
		),
	),
};
