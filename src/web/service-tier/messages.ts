// The service tier picker's texts. The tiers' own names and notes come from the host, in each provider's words.

/** `why` ending as a sentence does. */
function sentence(why: string): string {
	return /[.!?]$/.test(why) ? why : `${why}.`;
}

export const messages = {
	/** The picker's name, and what a pick announces. */
	picked: (tier: string) => `Service tier: ${tier}`,
	/** The picker's name after an answer the provider served at a lower tier than the one chosen. */
	pickedServed: (tier: string, served: string) =>
		`Service tier: ${tier}. The last answer was served at ${served.toLowerCase()}.`,
	/** After the chosen tier, the lower one the last answer was served at: "Priority (standard)". */
	served: (served: string) => `(${served.toLowerCase()})`,
	/** In the list, beside the chosen tier, after an answer served at a lower one. */
	servedNote: (served: string) => `Last answer served at ${served.toLowerCase()}`,
	refused: (tier: string, why: string) => `Service tier ${tier.toLowerCase()} wasn't set. ${sentence(why)}`,
};
