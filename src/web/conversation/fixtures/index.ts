// Every fixture, in the order the fixture list shows them.

import { bash } from "./bash.ts";
import { canvases } from "./canvases.ts";
import { codemode } from "./codemode.ts";
import { compacting, compaction } from "./compaction.ts";
import { empty } from "./empty.ts";
import { error } from "./error.ts";
import { extensionUi } from "./extension-ui.ts";
import type { ConversationFixture } from "./fixture.ts";
import { images } from "./images.ts";
import { long } from "./long.ts";
import { longAnswer } from "./long-answer.ts";
import { markers } from "./markers.ts";
import { noModel } from "./no-model.ts";
import { notices } from "./notices.ts";
import { queued } from "./queued.ts";
import { readOnly } from "./read-only.ts";
import { retry } from "./retry.ts";
import { runGoing } from "./run-going.ts";
import { shortExchange } from "./short-exchange.ts";
import { stopped } from "./stopped.ts";
import { streamingAnswer } from "./streaming-answer.ts";
import { toolsFinished } from "./tools-finished.ts";
import { webAccess } from "./web-access.ts";

/** The named states of a conversation that the fixture page draws. */
export const conversationFixtures: ConversationFixture[] = [
	empty,
	shortExchange,
	runGoing,
	toolsFinished,
	codemode,
	canvases,
	webAccess,
	longAnswer,
	streamingAnswer,
	queued,
	compaction,
	compacting,
	retry,
	error,
	stopped,
	images,
	bash,
	markers,
	extensionUi,
	notices,
	noModel,
	long,
	readOnly,
];
