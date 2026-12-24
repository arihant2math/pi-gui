// A session's Export, asked in place: a popover at the session's row with the format to choose, then where the file
// went, with its path to copy.

import { Button, CopyButton, SegmentedControl } from "@earendil-works/elanor-react";
import { useState } from "react";
import confirm from "../kit/confirm-popover.module.css";
import { ErrorLine } from "../kit/error-line.tsx";
import { Popover } from "../kit/overlays.ts";
import { errorText } from "../notices/notices.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";

type Format = "html" | "jsonl";

/** The export popover of the session named `name`, standing at `anchor`; `exportTo` writes the file. */
export function SessionExport({
	name,
	anchor,
	exportTo,
	onClose,
}: {
	name: string;
	anchor: Element | null;
	exportTo: (format: Format) => Promise<string>;
	onClose: () => void;
}) {
	const [format, setFormat] = useState<Format>("html");
	const [pending, setPending] = useState(false);
	const [refused, setRefused] = useState<string>();
	const [path, setPath] = useState<string>();
	const go = async () => {
		setPending(true);
		setRefused(undefined);
		try {
			setPath(await exportTo(format));
		} catch (error) {
			setRefused(errorText(error));
		}
		setPending(false);
	};
	return (
		<Popover.Root modal="trap-focus" onOpenChange={(open) => (open || pending ? undefined : onClose())} open>
			<Popover.Portal>
				<Popover.Positioner anchor={anchor} side="inline-end" sideOffset={4}>
					<Popover.Popup className={styles.export} data-rail-export="">
						<Popover.Title className={confirm.title}>{messages.exportTitle(name)}</Popover.Title>
						{path === undefined ? (
							<>
								<SegmentedControl.Root
									aria-label={messages.exportAs}
									onValueChange={([next]) =>
										next === "html" || next === "jsonl" ? setFormat(next) : undefined
									}
									value={[format]}
								>
									<SegmentedControl.Item value="html">{messages.exportHtml}</SegmentedControl.Item>
									<SegmentedControl.Item value="jsonl">{messages.exportJsonl}</SegmentedControl.Item>
								</SegmentedControl.Root>
								<ErrorLine text={refused} />
								<div className={confirm.buttons}>
									<Popover.Close render={<Button disabled={pending} hierarchy="secondary" />}>
										{messages.cancel}
									</Popover.Close>
									<Button onClick={go} pending={pending}>
										{messages.exportAct}
									</Button>
								</div>
							</>
						) : (
							<>
								<Popover.Description>{messages.exportedTo}</Popover.Description>
								<p className={styles.exportPath}>{path}</p>
								<div className={confirm.buttons}>
									<CopyButton copiedLabel={messages.copied} errorLabel={messages.couldntCopy} value={path}>
										{messages.copy}
									</CopyButton>
									<Popover.Close render={<Button />}>{messages.done}</Popover.Close>
								</div>
							</>
						)}
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
