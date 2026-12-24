// A short chime for a run that ended (app/attention.ts), drawn with Web Audio so it needs no file. Browsers and the
// Mac app's web view let a page sound only once the person pressed something on it: the audio is started at their
// first press or key, and rests between chimes.

import { stored } from "./stored.ts";

/** Whether a run that ends pings on this device. */
export const pingOn = stored("pi-gui.ping", true, (raw) => (typeof raw === "boolean" ? raw : undefined));

let audio: AudioContext | undefined;
/** Chimes that haven't died away: the audio rests once there are none. */
let ringing = 0;

const RING_MS = 600;

/** Starts the audio at the person's first press or key on the page. Call it once. */
export function armPing(): void {
	const start = () => {
		removeEventListener("pointerdown", start, true);
		removeEventListener("keydown", start, true);
		if (typeof AudioContext === "undefined") return;
		const started = new AudioContext();
		// Started within the press, the audio may start again later without one.
		started.resume().then(rest, () => {});
		audio = started;
	};
	addEventListener("pointerdown", start, true);
	addEventListener("keydown", start, true);
}

function rest(): void {
	if (ringing === 0) audio?.suspend().catch(() => {});
}

/** Plays the chime, where the person wants it and the page may sound. */
export function ping(): void {
	if (audio === undefined || !pingOn.read()) return;
	audio.resume().catch(() => {});
	// Two soft notes a fifth apart, each dying away; while the audio wakes its clock stands, so they wait for it.
	const now = audio.currentTime;
	for (const [at, frequency] of [
		[0, 880],
		[0.12, 1320],
	] as const) {
		const tone = new OscillatorNode(audio, { frequency });
		const fade = new GainNode(audio, { gain: 0 });
		fade.gain.setValueAtTime(0, now + at);
		fade.gain.linearRampToValueAtTime(0.15, now + at + 0.01);
		fade.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.4);
		tone.connect(fade).connect(audio.destination);
		tone.start(now + at);
		tone.stop(now + at + 0.4);
	}
	ringing++;
	setTimeout(() => {
		ringing--;
		rest();
	}, RING_MS);
}
