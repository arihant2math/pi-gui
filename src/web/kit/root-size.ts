// A size one part of the page tells the parts beside it: written on the root as a custom property while the part shows,
// so that styles elsewhere can stand clear of it.

/** Keeps `name` on the root at `measure()` pixels, taken anew as `element`'s size changes; the function returned ends it. */
export function holdRootSize(name: `--${string}`, element: Element, measure: () => number): () => void {
	const { style } = document.documentElement;
	const write = () => style.setProperty(name, `${measure()}px`);
	write();
	const observer = new ResizeObserver(write);
	observer.observe(element, { box: "border-box" });
	return () => {
		observer.disconnect();
		style.removeProperty(name);
	};
}
