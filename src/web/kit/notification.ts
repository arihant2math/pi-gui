// System notifications: the one place the page shows one from, for a run that ended or a request that opened while
// the window was out of sight, and for the agent's own notify tool. One shows only when the person allowed them: the
// browser's permission, asked for on a press and never on load, and the switch kept on this device.

import { useSyncExternalStore } from "react";
import { hasHost, hostNotifications, hostNotify } from "../app/host-bridge.ts";
import { stored } from "./stored.ts";

/** Whether notifications are on on this device, once the browser allows them. */
export const notificationsOn = stored("pi-gui.notifications", true, (raw) =>
	typeof raw === "boolean" ? raw : undefined,
);

/**
 * How the browser stands on notifications; "unsupported" where it has none. In the Mac app they are the app's own,
 * which macOS asks about itself the first time one shows: granted until the person turns them off for the app.
 */
export function notificationPermission(): NotificationPermission | "unsupported" {
	if (hasHost) return hostNotifications.read() ? "granted" : "denied";
	return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

/** Whether a notification would show now. */
export function canNotify(): boolean {
	return notificationPermission() === "granted" && notificationsOn.read();
}

/** Who follows whether a notification would show: told when the browser's answer is in. */
const followers = new Set<() => void>();

/** One function for every render: following anew would ask the browser again, which blocks the page. */
function followCanNotify(changed: () => void): () => void {
	followers.add(changed);
	const unfollow = notificationsOn.subscribe(changed);
	const unfollowHost = hostNotifications.subscribe(changed);
	return () => {
		followers.delete(changed);
		unfollow();
		unfollowHost();
	};
}

/** Whether a notification would show now, followed. */
export function useCanNotify(): boolean {
	return useSyncExternalStore(followCanNotify, canNotify);
}

/** Asks the browser's permission and turns notifications on; call it from a press. Answers whether they may show. */
export async function allowNotifications(): Promise<boolean> {
	if (!hasHost && typeof Notification === "undefined") return false;
	const allowed = hasHost || (await Notification.requestPermission()) === "granted";
	if (allowed) notificationsOn.write(true);
	for (const changed of followers) changed();
	return allowed;
}

/** What a notification says. */
export interface SystemNotification {
	title: string;
	body?: string;
	/** A later notification with the same tag takes this one's place. */
	tag?: string;
	/** The session it is about: in the Mac app a press shows it, in whichever window comes forward. */
	session?: string;
	/** Runs when the notification is pressed, after the window came forward. */
	onPress?(): void;
}

/** Shows a system notification where the person allowed them; answers whether it showed. */
export function showNotification({ title, body, tag, session, onPress }: SystemNotification): boolean {
	if (!canNotify()) return false;
	if (hostNotify(title, body, session, tag)) return true;
	const notification = new Notification(title, { body, tag });
	notification.onclick = () => {
		window.focus();
		onPress?.();
		notification.close();
	};
	return true;
}
