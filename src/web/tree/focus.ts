// Asking the Tree pane of a session for the keyboard's focus: `/tree` and a double Escape open the pane to move in
// it with the arrows at once. The pane may open only after it was asked, so the wish is kept until it takes it.

const wanted = new Set<string>();
const takers = new Map<string, () => void>();

/** Gives the keyboard's focus to the tree of `session`, now or as soon as its pane shows. */
export function focusTree(session: string): void {
	const take = takers.get(session);
	if (take === undefined) wanted.add(session);
	else take();
}

/** Makes `take` what focuses the tree of `session` while its pane shows; the answer ends that. */
export function onTreeFocus(session: string, take: () => void): () => void {
	takers.set(session, take);
	if (wanted.delete(session)) take();
	return () => {
		if (takers.get(session) === take) takers.delete(session);
	};
}
