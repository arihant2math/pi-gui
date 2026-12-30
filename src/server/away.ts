// What this Mac does while the person is away from it: stays awake while a session is at work or their phone may
// connect, and lets the phone in (phone-link.ts). Both end by themselves, so a Mac left alone sleeps in the end:
// - A session at work counts for `workHours` after the person's last message in any session: one that hangs doesn't
//   keep the Mac awake for good.
// - Phone access ends `phoneHours` after a phone was last connected or a session at work last counted.
// On battery neither keeps it awake unless the person said so.

import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import type { AwaySettings, AwayState } from "../protocol/methods.ts";
import { Awake, onBattery } from "./awake.ts";
import { PhoneLink } from "./phone-link.ts";

/** How often it is looked at whether a time ran out or the power changed, in milliseconds. */
const EVERY = 30_000;
const HOUR = 3_600_000;
const MOST_HOURS = 168;

const DEFAULTS: AwaySettings = { whileWorking: true, onBattery: false, display: false, workHours: 4, phoneHours: 2 };

/** What the file keeps: the settings, this Mac's secret key, and the phones that may connect. */
interface Saved {
	settings: AwaySettings;
	key: string;
	phones: { id: string; name: string }[];
}

/** What it works on. */
export interface AwayParts {
	/** The file its settings and phones are kept in. */
	file: string;
	/** The server's launch link. */
	url(): string;
	/** Whether a session is at work. */
	isWorking(): boolean;
	/** Tell the pages. */
	changed(state: AwayState): void;
}

/** Keeps this Mac awake and lets phones in, for as long as it should. */
export class Away {
	private readonly parts: AwayParts;
	private readonly saved: Saved;
	private readonly awake = new Awake();
	private readonly link: PhoneLink;
	private readonly timer = setInterval(() => void this.look(), EVERY).unref();
	private battery = false;
	/** When the person last wrote in a session. */
	private spokeAt = Date.now();
	/** Phone access while it is on: whether it is of use now, and when it last was. */
	private access: { battery: boolean; inUse: boolean; usedAt: number } | undefined;
	private told = "";
	private closed = false;

	constructor(parts: AwayParts) {
		this.parts = parts;
		this.saved = read(parts.file);
		this.link = new PhoneLink({
			url: parts.url,
			isPaired: (id) => this.saved.phones.some((phone) => phone.id === id),
			paired: (phone) => {
				this.saved.phones.push(phone);
				this.save();
			},
			changed: () => void this.look(),
		});
	}

	/** How it stands now. */
	async state(): Promise<AwayState> {
		this.battery = await onBattery();
		return this.current();
	}

	/** Change some of the settings. */
	async set(patch: object): Promise<void> {
		for (const [key, value] of Object.entries(patch)) {
			if (!Object.hasOwn(DEFAULTS, key) || typeof value !== typeof DEFAULTS[key as keyof AwaySettings])
				throw new Error(`"${key}" is not a setting.`);
			if (typeof value === "number" && !(value > 0 && value <= MOST_HOURS))
				throw new Error(`Enter a number of hours up to ${MOST_HOURS}.`);
		}
		this.saved.settings = { ...this.saved.settings, ...patch };
		this.save();
		await this.look();
	}

	/** The person wrote in a session. */
	spoke(): void {
		this.spokeAt = Date.now();
		void this.look();
	}

	/** A session began or ended its work. */
	workChanged(): void {
		void this.look();
	}

	/** Let the paired phones in; `battery` keeps this Mac awake for them on battery this once. */
	async allow(battery: boolean): Promise<void> {
		await this.link.open(Buffer.from(this.saved.key, "hex"));
		this.access = { battery, inUse: false, usedAt: Date.now() };
		// The key is this Mac's for good once a phone may have seen it.
		this.save();
		await this.look();
	}

	/** Let no phone in any more. */
	async end(): Promise<void> {
		this.access = undefined;
		await this.link.close();
		await this.look();
	}

	/** A link that pairs one phone. */
	pair(): Promise<{ link: string; until: number }> {
		return this.link.pair();
	}

	/** Let a phone in no more, until it is paired anew. */
	async forget(id: string): Promise<void> {
		this.saved.phones = this.saved.phones.filter((phone) => phone.id !== id);
		this.save();
		this.link.drop(id);
		await this.look();
	}

	/** Let this Mac sleep and no phone in: the server ends. */
	async close(): Promise<void> {
		this.closed = true;
		clearInterval(this.timer);
		this.awake.release();
		await this.link.close();
	}

	/** Look at what goes on now: stay awake or not, end phone access whose time ran out, and tell the pages. */
	private async look(): Promise<void> {
		if (this.access || this.parts.isWorking()) this.battery = await onBattery();
		if (this.closed) return;
		const { settings } = this.saved;
		const now = Date.now();
		const isWorking = this.parts.isWorking() && now - this.spokeAt < settings.workHours * HOUR;
		if (this.access) {
			this.access.inUse = isWorking || this.link.isConnected();
			if (this.access.inUse) this.access.usedAt = now;
			else if (now - this.access.usedAt >= settings.phoneHours * HOUR) return this.end();
		}
		const hasPower = !this.battery || settings.onBattery;
		const forWork = settings.whileWorking && isWorking && hasPower;
		const forPhone = this.access !== undefined && (hasPower || this.access.battery);
		if (forWork || forPhone) this.awake.hold(settings.display);
		else this.awake.release();
		const state = this.current();
		const telling = JSON.stringify(state);
		if (telling === this.told) return;
		this.told = telling;
		this.parts.changed(state);
	}

	private current(): AwayState {
		const { settings, phones } = this.saved;
		return {
			settings,
			awake: this.awake.held,
			onBattery: this.battery,
			access: this.access && {
				until: this.access.inUse ? undefined : this.access.usedAt + settings.phoneHours * HOUR,
				battery: this.access.battery,
			},
			phones: phones.map(({ id, name }) => ({ id, name, connected: this.link.isConnected(id) })),
		};
	}

	/** Written beside the file and moved into its place, so that a crash leaves the old one whole. */
	private save(): void {
		const written = `${this.parts.file}.new`;
		// For the person alone to read: it holds this Mac's secret key.
		writeFileSync(written, `${JSON.stringify(this.saved, null, 2)}\n`, { mode: 0o600 });
		renameSync(written, this.parts.file);
	}
}

/** What was saved, or a new start where nothing was. */
function read(file: string): Saved {
	let saved: Partial<Saved> = {};
	try {
		saved = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error(`Couldn't read ${file}: ${error}`);
	}
	return {
		settings: { ...DEFAULTS, ...saved.settings },
		key: saved.key ?? randomBytes(32).toString("hex"),
		phones: saved.phones ?? [],
	};
}
