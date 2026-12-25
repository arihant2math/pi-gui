// What a run of an agent used, added up from the entries its session gained.

import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import type { SessionEntry } from "../../../protocol/session.ts";
import { usageOf } from "../../snapshot.ts";

/** A model as a `usage` entry names it. */
type Billed = Pick<AssistantMessage, "provider" | "model">;

function add(into: Usage, usage: Usage): void {
	into.input += usage.input;
	into.output += usage.output;
	into.cacheRead += usage.cacheRead;
	into.cacheWrite += usage.cacheWrite;
	into.totalTokens += usage.totalTokens;
	for (const part of ["input", "output", "cacheRead", "cacheWrite", "total"] as const) {
		into.cost[part] += usage.cost[part];
	}
}

/** What a run used so far, by model: its answers, its summaries, and what its own subagents did, at any depth. */
export class Used {
	private readonly models = new Map<string, Billed & { usage: Usage }>();
	/** The model that answers, as its latest message names it. */
	private answering: Billed | undefined;

	/** `model` is taken for the one that answers until a message names it. */
	constructor(model: Billed | undefined) {
		this.answering = model;
	}

	/** Count an entry the run's session gained. */
	count(entry: SessionEntry): void {
		if (entry.type === "message" && entry.message.role === "assistant") {
			const { provider, model, responseModel } = entry.message;
			this.answering = { provider, model: responseModel ?? model };
		}
		const usage = usageOf(entry);
		// The usage of a tool or a summary names no model.
		const billed = entry.type === "usage" ? entry : this.answering;
		if (!usage || !billed) return;
		const { provider, model } = billed;
		const key = `${provider}/${model}`;
		const sum = this.models.get(key);
		if (sum) add(sum.usage, usage);
		else this.models.set(key, { provider, model, usage: structuredClone(usage) });
	}

	/** Dollars, over all models. */
	get cost(): number {
		return this.byModel().reduce((sum, { usage }) => sum + usage.cost.total, 0);
	}

	byModel(): (Billed & { usage: Usage })[] {
		return [...this.models.values()];
	}
}
