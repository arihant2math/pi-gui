// The speed figure's texts.

const NUMBER = new Intl.NumberFormat();
const WHOLE = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
const TENTHS = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A rate as exact as it is worth reading: "84", "7.4". */
function rate(tokensPerSecond: number): string {
	return (tokensPerSecond < 10 ? TENTHS : WHOLE).format(tokensPerSecond);
}

export const messages = {
	/** The figure: the rate, or a dash for an answer without one ("84 tok/s", "– tok/s"). */
	figure: (tokensPerSecond: number | undefined) =>
		`${tokensPerSecond === undefined ? "–" : rate(tokensPerSecond)} tok/s`,
	nameNow: (tokensPerSecond: number) => `Speed: ${rate(tokensPerSecond)} tokens per second`,
	nameLast: (tokensPerSecond: number | undefined) =>
		tokensPerSecond === undefined
			? "Speed of the last answer: not measured"
			: `Speed of the last answer: ${rate(tokensPerSecond)} tokens per second`,
	title: "Speed, last answer",
	firstToken: "Time to first token",
	output: "Output",
	streaming: "Time writing",
	tokens: (count: number) => (count === 1 ? "1 token" : `${NUMBER.format(count)} tokens`),
	/** A time short of a second in milliseconds, else in seconds: "820 ms", "14.3 s". */
	time: (ms: number) => (ms < 1000 ? `${WHOLE.format(ms)} ms` : `${TENTHS.format(ms / 1000)} s`),
	noFigure: "–",
};
