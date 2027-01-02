// A session's Share, asked in place: a popover at the session's row with where to and who can open it, then the link to
// copy or open.

import { Button, ButtonLink, CopyButton, SegmentedControl } from "@earendil-works/elanor-react";
import { useEffect, useState } from "react";
import type { ShareDestination, ShareVisibility } from "../../protocol/methods.ts";
import confirm from "../kit/confirm-popover.module.css";
import { ErrorLine } from "../kit/error-line.tsx";
import { Popover } from "../kit/overlays.ts";
import { errorText } from "../notices/notices.ts";
import { messages } from "./messages.ts";
import styles from "./rail.module.css";

/**
 * The share popover of the session named `name`, standing at `anchor`. It starts on what `preferred` answers, where pi
 * itself would share; `share` uploads the session and answers its link.
 */
export function SessionShare({
	name,
	anchor,
	preferred,
	share,
	onClose,
}: {
	name: string;
	anchor: Element | null;
	preferred: () => Promise<ShareDestination>;
	share: (destination: ShareDestination, visibility: ShareVisibility) => Promise<string>;
	onClose: () => void;
}) {
	const [destination, setDestination] = useState<ShareDestination>();
	const [visibility, setVisibility] = useState<ShareVisibility>("organization");
	const [pending, setPending] = useState(false);
	const [refused, setRefused] = useState<string>();
	const [url, setUrl] = useState<string>();
	// Asked once, as it opens. Without an answer nothing is chosen, and the person chooses.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	useEffect(() => {
		preferred().then(
			(answer) => setDestination((chosen) => chosen ?? answer),
			() => {},
		);
	}, []);
	const go = async () => {
		if (destination === undefined) return;
		setPending(true);
		setRefused(undefined);
		try {
			setUrl(await share(destination, visibility));
		} catch (error) {
			setRefused(errorText(error));
		}
		setPending(false);
	};
	return (
		<Popover.Root modal="trap-focus" onOpenChange={(open) => (open || pending ? undefined : onClose())} open>
			<Popover.Portal>
				<Popover.Positioner anchor={anchor} side="inline-end" sideOffset={4}>
					<Popover.Popup className={styles.export} data-rail-share="">
						<Popover.Title className={confirm.title}>{messages.shareTitle(name)}</Popover.Title>
						{url === undefined ? (
							<>
								<SegmentedControl.Root
									aria-label={messages.shareTo}
									disabled={pending}
									onValueChange={([next]) =>
										next === "radius" || next === "gist" ? setDestination(next) : undefined
									}
									value={destination === undefined ? [] : [destination]}
								>
									<SegmentedControl.Item value="radius">{messages.shareRadius}</SegmentedControl.Item>
									<SegmentedControl.Item value="gist">{messages.shareGist}</SegmentedControl.Item>
								</SegmentedControl.Root>
								{destination === "radius" ? (
									<SegmentedControl.Root
										aria-label={messages.shareWith}
										disabled={pending}
										onValueChange={([next]) =>
											next === "organization" || next === "public" ? setVisibility(next) : undefined
										}
										value={[visibility]}
									>
										<SegmentedControl.Item value="organization">
											{messages.shareOrganization}
										</SegmentedControl.Item>
										<SegmentedControl.Item value="public">{messages.sharePublic}</SegmentedControl.Item>
									</SegmentedControl.Root>
								) : null}
								<Popover.Description>
									{destination === "gist" ? messages.shareGistText : messages.shareText}
								</Popover.Description>
								<ErrorLine text={refused} />
								<div className={confirm.buttons}>
									<Popover.Close render={<Button disabled={pending} hierarchy="secondary" />}>
										{messages.cancel}
									</Popover.Close>
									<Button disabled={destination === undefined} onClick={go} pending={pending}>
										{messages.shareAct}
									</Button>
								</div>
							</>
						) : (
							<>
								<Popover.Description>{messages.sharedAt}</Popover.Description>
								<p className={styles.exportPath}>{url}</p>
								<div className={confirm.buttons}>
									<ButtonLink hierarchy="secondary" href={url} rel="noreferrer" target="_blank">
										{messages.openLink}
									</ButtonLink>
									<CopyButton copiedLabel={messages.copied} errorLabel={messages.couldntCopy} value={url}>
										{messages.copyLink}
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
