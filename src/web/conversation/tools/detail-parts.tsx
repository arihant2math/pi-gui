// The small parts tool cards' details share beside their code blocks: a quiet line, why a call failed, a failed
// call's error block, a labelled part, a result's pictures.

import { Text } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import { imagesOf } from "../model/content.ts";
import type { Call } from "../model/rows.ts";
import { Pictures } from "../transcript/pictures.tsx";
import { errorText } from "./call-text.ts";
import { CodeBlock } from "./code-block.tsx";
import styles from "./detail-parts.module.css";
import { messages } from "./messages.ts";

/** A quiet line under a step's blocks. */
export function Note({ children }: { readonly children: string }) {
	return <Text className={styles.note}>{children}</Text>;
}

/** Why a call failed, in the negative colour, where no block says it. */
export function FailureLine({ children }: { readonly children: string }) {
	return <Text className={styles.failure}>{children}</Text>;
}

/** A failed call's error as its tool worded it, in an Error block; nothing for any other call. */
export function ErrorBlock({ call }: { readonly call: Call }) {
	const error = errorText(call);
	return error === undefined ? null : <CodeBlock label={messages.error} code={error} keep="start" error />;
}

/** A part of an open step under a label, as a code block is under its own. */
export function Part({ label, children }: { readonly label: string; readonly children: ReactNode }) {
	return (
		<section className={styles.part}>
			<span className={styles.label}>{label}</span>
			{children}
		</section>
	);
}

/** The pictures in a call's result under their label; nothing without any. */
export function CallPictures({ call, session }: { readonly call: Call; readonly session: string }) {
	const images = imagesOf(call.content);
	if (images.length === 0) return null;
	return (
		<Part label={messages.images(images.length)}>
			<Pictures images={images} session={session} />
		</Part>
	);
}
