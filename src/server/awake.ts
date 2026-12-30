// Keeping this Mac awake, through the system's own `caffeinate`: it holds off the sleep of a Mac nobody uses, and
// nothing else. A closed lid and the person's own Sleep put it to sleep all the same. Where there is no `caffeinate`
// (another system), nothing is held.

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { promisify } from "node:util";

/** Whether this Mac runs on its battery. One that can't be asked has none. */
export async function onBattery(): Promise<boolean> {
	try {
		return (await promisify(execFile)("pmset", ["-g", "batt"])).stdout.includes("'Battery Power'");
	} catch {
		return false;
	}
}

/** Holds this Mac awake, or lets it sleep. */
export class Awake {
	private holder: { process: ChildProcess; display: boolean } | undefined;

	/** Whether this Mac is held awake. */
	get held(): boolean {
		return this.holder !== undefined;
	}

	/** Hold this Mac awake, with its display when `display` says so. */
	hold(display: boolean): void {
		if (this.holder?.display === display) return;
		this.release();
		// It ends with this process too, however this one goes.
		const args = [display ? "-di" : "-i", "-w", String(process.pid)];
		const holder = { process: spawn("caffeinate", args, { stdio: "ignore" }), display };
		const gone = () => {
			if (this.holder === holder) this.holder = undefined;
		};
		holder.process.once("error", gone).once("exit", gone);
		this.holder = holder;
	}

	/** Let this Mac sleep when it would. */
	release(): void {
		this.holder?.process.kill();
		this.holder = undefined;
	}
}
