// When the intro plays: once per window, the first time its page loads there. The window's `sessionStorage` is the
// memory: a reload or another address in the same window finds it, a new window (each launch of the Mac app) starts
// without it.

const KEY = "pi-gui.intro";

/**
 * Whether the intro plays now, in the window that keeps `storage()`: it then counts as played there. A window that
 * keeps nothing plays none, since it could not tell a reload from a start.
 */
export function playsNow(storage: () => Pick<Storage, "getItem" | "setItem">): boolean {
	try {
		const kept = storage();
		if (kept.getItem(KEY) !== null) return false;
		kept.setItem(KEY, "played");
		return true;
	} catch {
		return false;
	}
}
