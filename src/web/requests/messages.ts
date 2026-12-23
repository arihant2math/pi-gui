// The words of an agent's requests to the person.

export const messages = {
	cancel: "Cancel",
	decline: "Decline",
	yes: "Yes",
	no: "No",
	send: "Send",
	sending: "Sending…",
	save: "Save",
	saving: "Saving…",
	other: "Other",
	otherAnswer: "Your answer",
	/** Which of the waiting requests this is: "1 of 3". */
	position: (index: number, count: number) => `${index} of ${count}`,
	/** How long until the request closes on its own: "Closes in 42s", "Closes in 2m 5s". */
	closesIn: (seconds: number) =>
		seconds < 60 ? `Closes in ${seconds}s` : `Closes in ${Math.floor(seconds / 60)}m ${seconds % 60}s`,
	/** An answer that didn't reach the agent, then why. */
	couldntSend: (why: string) => `Couldn't send your answer: ${why}`,
};
