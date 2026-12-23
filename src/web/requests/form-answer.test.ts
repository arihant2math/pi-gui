// What a form answers, and when it has no answer yet.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormQuestion } from "../../protocol/session.ts";
import { formAnswer, OTHER, optionValue } from "./form-answer.ts";

const options = ["staging", "production"].map((label) => ({ label, description: undefined }));
const questions: FormQuestion[] = [
	{ id: "db", kind: "choice", question: "Which database?", options, multiple: false, allowOther: true },
	{ id: "tables", kind: "choice", question: "Which tables?", options, multiple: true, allowOther: true },
	{ id: "why", kind: "text", question: "Why?", placeholder: undefined, multiline: true },
];

test("a form answers a label, the labels in the options' order, and the trimmed text", () => {
	const drafts = {
		db: { text: "", chosen: [optionValue(1)] },
		tables: { text: " audit_log ", chosen: [OTHER, optionValue(1), optionValue(0)] },
		why: { text: " The migration is ready.\n", chosen: [] },
	};
	assert.deepEqual(formAnswer(questions, drafts), {
		db: "production",
		tables: ["staging", "production", "audit_log"],
		why: "The migration is ready.",
	});
});

test("the text under Other is a single choice's answer", () => {
	const drafts = { db: { text: "a local copy", chosen: [OTHER] } };
	assert.deepEqual(formAnswer(questions.slice(0, 1), drafts), { db: "a local copy" });
});

test("a form has no value while a question has no answer", () => {
	const db = { text: "", chosen: [optionValue(0)] };
	const why = { text: "Because.", chosen: [] };
	assert.equal(formAnswer(questions, { db, why }), undefined);
	assert.equal(formAnswer(questions, { db, tables: { text: " ", chosen: [OTHER] }, why }), undefined);
	assert.equal(formAnswer(questions, { db, tables: db, why: { text: "  ", chosen: [] } }), undefined);
});
