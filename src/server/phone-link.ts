// The way in for the person's phones: an iroh endpoint, open only while phone access is on. The app on the phone
// (ios/) dials this Mac by its public key, over the internet where it must and directly where it can, and stands in
// for it there: it listens at this server's own address on the phone, and every connection made to it arrives here as
// one stream, which is joined to the server's port. The page, its cookie and its token are thereby the same as here.
//
// Who may connect: a phone's first stream says `{name, secret}` and is answered `{url}`, the server's launch link, or
// `{refused: "unpaired"}`. iroh has proved the phone's key by then. A key not known yet is let in, and known from then
// on, when it brings the secret of the pairing link on screen, which serves one phone and not for long.

import { execFile } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { connect } from "node:net";
import { hostname } from "node:os";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { BiStream, Connection, Endpoint, Incoming, RecvStream } from "@number0/iroh";

/** The protocol's name, which the app dials (ios/Sources/Tunnel.swift). */
const PROTOCOL = Buffer.from("pi-gui/1");
/** How long a pairing link serves. */
const PAIRING = 10 * 60_000;
/** How long a phone may take to say who it is, and one refused to hang up. */
const GREETING = 10_000;

/** What the link asks and tells its owner. */
export interface PhoneLinkOwner {
	/** The server's launch link, which a phone let in opens. */
	url(): string;
	isPaired(id: string): boolean;
	paired(phone: { id: string; name: string }): void;
	/** A phone connected or left. */
	changed(): void;
}

/** The phones' way in. */
export class PhoneLink {
	private readonly owner: PhoneLinkOwner;
	private endpoint: Promise<Endpoint> | undefined;
	private pairing: { secret: string; until: number } | undefined;
	private readonly connections = new Map<Connection, string>();

	constructor(owner: PhoneLinkOwner) {
		this.owner = owner;
	}

	/** Whether the phone with this key is connected; without one, whether any is. */
	isConnected(id?: string): boolean {
		return id === undefined ? this.connections.size > 0 : [...this.connections.values()].includes(id);
	}

	/** Let phones in, at the public key of `key`. */
	async open(key: Uint8Array): Promise<void> {
		if (this.endpoint) return void (await this.endpoint);
		this.endpoint = bind(key);
		try {
			void this.accept(await this.endpoint);
		} catch (error) {
			this.endpoint = undefined;
			throw error;
		}
	}

	/** Let nobody in any more, those connected included. */
	async close(): Promise<void> {
		const endpoint = this.endpoint;
		this.endpoint = undefined;
		this.pairing = undefined;
		await (await endpoint)?.close();
	}

	/** A link that pairs one phone. An earlier one serves no more. */
	async pair(): Promise<{ link: string; until: number }> {
		const endpoint = await this.endpoint;
		if (!endpoint) throw new Error("Phone access is off.");
		const secret = randomBytes(16).toString("base64url");
		const until = Date.now() + PAIRING;
		this.pairing = { secret, until };
		const link = new URLSearchParams({ mac: endpoint.id().toString(), secret, name: await machineName() });
		return { link: `pigui://pair?${link}`, until };
	}

	/** Hang up on a phone. */
	drop(id: string): void {
		for (const [connection, phone] of this.connections)
			if (phone === id) connection.close(0n, Buffer.from("removed"));
	}

	private async accept(endpoint: Endpoint): Promise<void> {
		for (;;) {
			const incoming = await endpoint.acceptNext();
			if (!incoming) return;
			// One that fails is that phone's to try again.
			void this.serve(incoming).catch(() => {});
		}
	}

	private async serve(incoming: Incoming): Promise<void> {
		const connection = await (await incoming.accept()).connect();
		const id = connection.remoteId().toString();
		const late = setTimeout(() => connection.close(1n, Buffer.from("greeting")), GREETING).unref();
		const greeting = await connection.acceptBi();
		const isLetIn = this.admits(id, Buffer.from(await greeting.recv.readToEnd(4096)).toString());
		const answer = isLetIn ? { url: this.owner.url() } : { refused: "unpaired" };
		await greeting.send.writeAll(Buffer.from(JSON.stringify(answer)));
		await greeting.send.finish();
		if (!isLetIn) return;
		clearTimeout(late);
		this.connections.set(connection, id);
		this.owner.changed();
		try {
			const port = Number(new URL(this.owner.url()).port);
			for (;;) void join(await connection.acceptBi(), port);
		} finally {
			this.connections.delete(connection);
			this.owner.changed();
		}
	}

	private admits(id: string, greeting: string): boolean {
		if (this.owner.isPaired(id)) return true;
		const { name, secret } = JSON.parse(greeting) as { name?: unknown; secret?: unknown };
		if (!this.pairing || Date.now() > this.pairing.until || typeof secret !== "string") return false;
		const [given, wanted] = [Buffer.from(secret), Buffer.from(this.pairing.secret)];
		if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return false;
		this.pairing = undefined;
		this.owner.paired({ id, name: (typeof name === "string" && name.trim().slice(0, 64)) || "Phone" });
		return true;
	}
}

/** What the person calls this Mac; the network may know it by another name. */
async function machineName(): Promise<string> {
	try {
		return (await promisify(execFile)("scutil", ["--get", "ComputerName"])).stdout.trim();
	} catch {
		return hostname();
	}
}

async function bind(key: Uint8Array): Promise<Endpoint> {
	// Loaded once a phone is let in: it is a native module, which not every machine that runs the server has.
	const { Endpoint } = await import("@number0/iroh");
	return Endpoint.bind({ secretKey: key, alpns: [PROTOCOL] });
}

/** Join a phone's stream to the server's port, until either side is done. */
async function join({ send, recv }: BiStream, port: number): Promise<void> {
	const socket = connect(port, "127.0.0.1");
	const answer = async () => {
		for await (const chunk of socket) await send.writeAll(chunk);
		await send.finish();
	};
	try {
		await Promise.all([pipeline(chunks(recv), socket), answer()]);
	} catch {
		// The phone or the server hung up: so does the other. A stream that is over already can't be ended again.
		socket.destroy();
		await Promise.allSettled([send.reset(0n), recv.stop(0n)]);
	}
}

async function* chunks(stream: RecvStream): AsyncGenerator<Uint8Array> {
	for (;;) {
		const chunk = await stream.read(65_536);
		if (chunk.length === 0) return;
		yield chunk;
	}
}
