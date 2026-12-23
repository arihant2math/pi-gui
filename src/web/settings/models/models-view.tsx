// The Models section drawn over its models and pi's defaults: the default model, the cycle in its order, then every
// signed-in provider's models behind a fold, each with a switch for the cycle; a search ranks them as the model
// picker's does. The providers that aren't signed in stand folded at the end. Never more rows than a person asked
// for: a fold shows its first hundred, a search its first fifty, until asked for the rest.

import { ArrowDownwardIcon } from "@earendil-works/elanor-icons-react/arrow-downward";
import { ArrowUpwardIcon } from "@earendil-works/elanor-icons-react/arrow-upward";
import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { MoreHorizIcon } from "@earendil-works/elanor-icons-react/more-horiz";
import { Button, ButtonLink, CopyButton, IconButton, Switch } from "@earendil-works/elanor-react";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { memo, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type ListedModel, type ModelGroup, rankedModels } from "../../conversation/composer/footer/model-list.ts";
import { ErrorLine } from "../../kit/error-line.tsx";
import { Menu } from "../../kit/overlays.ts";
import { messages as modelMessages } from "../../models/messages.ts";
import { inScope, keyOf, moved, type Scope, toggled, withAll, without } from "../../models/scope.ts";
import { Folded } from "../mcp/folded.tsx";
import { ActionRow, FoldRow, RowHeading, RowList, RowNote, SearchField, ValueRow } from "../rows.tsx";
import type { Listing } from "./listing.ts";
import { messages } from "./messages.ts";
import styles from "./models.module.css";

/** How many rows an opened provider shows before it is asked for all of them. */
const FOLD_SHOWN = 100;

/** How many results a search shows at first, and how many more each time it is asked. */
const FOUND_SHOWN = 50;

/** What the view takes: the models, pi's defaults, and what each change does. */
export interface ModelsViewProps {
	listing: Listing;
	scope: Scope;
	/** The default model, as `provider/id`. */
	defaultModel: string | undefined;
	/** The level a model starts thinking at where it has its own, by `provider/id`. */
	levels: Readonly<Record<string, ThinkingLevel>>;
	/** A models.json pi couldn't read: what it said, the file, and its path as people write it. */
	broken: { why: string; file: string; shown: string } | undefined;
	/** Next model's key, where it has one. */
	cycleKey: string | undefined;
	/** The settings stand over a session, which follows a change at once. */
	overSession: boolean;
	/** Why the last change wasn't saved. */
	refused: string | undefined;
	/** The Providers section's address. */
	providersHref: string;
	onScope(scope: Scope): void;
	onDefault(model: ListedModel): void;
	onLevel(model: ListedModel, level: ThinkingLevel | null): void;
}

/** What a row does, the same functions for as long as the view shows, so a row renders only for its own change. */
interface Acts {
	toggle(key: string): void;
	move(key: string, by: -1 | 1): void;
	setDefault(model: ListedModel): void;
	setLevel(model: ListedModel, level: ThinkingLevel | null): void;
}

/** The Models section over its data (see the file's head). */
export function ModelsView(props: ModelsViewProps) {
	const { listing, scope, defaultModel, levels, broken } = props;
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
	const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
	const [restOpen, setRestOpen] = useState(false);
	const [found, setFound] = useState(FOUND_SHOWN);

	const usable = useMemo(() => listing.usable.flatMap((group) => group.models), [listing.usable]);
	const all = useMemo(() => usable.map((model) => keyOf(model.info)), [usable]);
	const byKey = useMemo(() => new Map(usable.map((model) => [keyOf(model.info), model])), [usable]);
	// A search looks among the models in sight: the rest only while their fold is open.
	const ranked = useMemo(
		() => rankedModels(restOpen ? [...listing.usable, ...listing.rest] : listing.usable, query),
		[listing, restOpen, query],
	);

	const latest = useRef({ ...props, all });
	useLayoutEffect(() => {
		latest.current = { ...props, all };
	});
	const acts = useMemo<Acts>(() => {
		const now = () => latest.current;
		return {
			toggle: (key) => now().onScope(toggled(now().scope, now().all, key)),
			move: (key, by) => now().onScope(moved(now().scope, key, by)),
			setDefault: (model) => now().onDefault(model),
			setLevel: (model, level) => now().onLevel(model, level),
		};
	}, []);

	const row = (
		model: ListedModel,
		extra?: { provider?: boolean; at?: number; last?: boolean; pinned?: ThinkingLevel },
	) => {
		const key = keyOf(model.info);
		return (
			<ModelRow
				acts={acts}
				at={extra?.at}
				isDefault={key === defaultModel}
				key={model.key}
				last={extra?.last}
				// In the cycle, the level its entry pins is the one a switch to the model takes.
				level={extra?.pinned ?? levels[key]}
				model={model}
				on={inScope(scope, key)}
				showProvider={extra?.provider === true}
			/>
		);
	};
	// While searching, the buttons act on what was found; else on every model.
	const targets = ranked?.filter((model) => model.info.available).map((model) => keyOf(model.info));
	const chosen = defaultModel === undefined ? undefined : byKey.get(defaultModel);

	return (
		<>
			{broken === undefined ? null : (
				<div className={styles.broken} data-models-file="broken">
					<ErrorLine text={messages.fileBroken(broken.why)} />
					<span className={styles.path}>
						{broken.shown}
						<CopyButton aria-label={messages.copyPath} value={broken.file} />
					</span>
				</div>
			)}
			<RowNote>
				{messages.note(props.cycleKey)} {props.overSession ? messages.savedHereToo : messages.savedForAll}
			</RowNote>
			<ErrorLine text={props.refused} />
			<RowList>
				<ValueRow
					label={messages.defaultModel}
					value={
						chosen === undefined
							? (defaultModel ?? messages.notChosen)
							: messages.modelOf(chosen.info.name, chosen.providerLabel)
					}
				/>
			</RowList>

			{scope === undefined ? (
				<RowNote>{messages.everyModel}</RowNote>
			) : (
				<>
					<RowHeading>{messages.cycle}</RowHeading>
					{scope.length === 0 ? <RowNote>{messages.noneOn}</RowNote> : null}
					<RowList>
						{scope.map((entry, at) => {
							const model = byKey.get(entry.key);
							if (model !== undefined)
								return row(model, {
									provider: true,
									at,
									last: at === scope.length - 1,
									pinned: entry.thinkingLevel,
								});
							return (
								<ValueRow
									control={
										<IconButton
											aria-label={messages.remove(entry.key)}
											onClick={() => acts.toggle(entry.key)}
										>
											<CloseIcon />
										</IconButton>
									}
									description={messages.notOffered}
									key={entry.key}
									label={entry.key}
								/>
							);
						})}
					</RowList>
				</>
			)}

			<RowHeading>{messages.allModels}</RowHeading>
			<SearchField
				onChange={(next) => {
					setQuery(next);
					setFound(FOUND_SHOWN);
				}}
				placeholder={messages.search}
				value={query}
			/>
			{usable.length === 0 ? null : (
				<div className={styles.bulk}>
					<Button
						density="compact"
						disabled={scope === undefined}
						hierarchy="tertiary"
						onClick={() => props.onScope(withAll(scope, all, targets))}
					>
						{targets === undefined ? messages.allOn : messages.theseOn}
					</Button>
					<Button
						density="compact"
						hierarchy="tertiary"
						onClick={() => props.onScope(without(scope, all, targets))}
					>
						{targets === undefined ? messages.allOff : messages.theseOff}
					</Button>
				</div>
			)}

			{ranked !== undefined ? (
				ranked.length === 0 ? (
					<RowNote>{messages.noneFound}</RowNote>
				) : (
					<RowList>
						{ranked.slice(0, found).map((model) => row(model, { provider: true }))}
						{ranked.length <= found ? null : (
							<ActionRow label={messages.showMore} onChoose={() => setFound(found + FOUND_SHOWN)} />
						)}
					</RowList>
				)
			) : (
				<>
					{usable.length === 0 ? <RowNote>{messages.noProviders}</RowNote> : null}
					<RowList>
						{listing.usable.map((group) => {
							const keys = group.models.map((model) => keyOf(model.info));
							const on = keys.filter((key) => inScope(scope, key)).length;
							const isOpen = open.has(group.provider ?? "");
							const shown = whole.has(group.provider ?? "") ? group.models : group.models.slice(0, FOLD_SHOWN);
							return (
								<ProviderFold
									count={group.models.length}
									description={scope === undefined ? undefined : messages.onOf(on, keys.length)}
									group={group}
									key={group.provider}
									onToggle={() => setOpen(flipped(open, group.provider ?? ""))}
									open={isOpen}
								>
									<ValueRow
										control={
											<span className={styles.controls}>
												<Button
													density="compact"
													disabled={on === keys.length}
													hierarchy="tertiary"
													onClick={() => props.onScope(withAll(scope, all, keys))}
												>
													{messages.providerOn}
												</Button>
												<Button
													density="compact"
													disabled={on === 0}
													hierarchy="tertiary"
													onClick={() => props.onScope(without(scope, all, keys))}
												>
													{messages.providerOff}
												</Button>
											</span>
										}
										label={<span className={styles.mark}>{messages.models(keys.length)}</span>}
									/>
									{shown.map((model) => row(model))}
									{shown.length === group.models.length ? null : (
										<ActionRow
											label={messages.showAll(group.models.length)}
											onChoose={() => setWhole(flipped(whole, group.provider ?? ""))}
										/>
									)}
								</ProviderFold>
							);
						})}
					</RowList>
				</>
			)}

			{listing.rest.length === 0 || ranked !== undefined ? null : (
				<RowList>
					<FoldRow
						count={listing.rest.length}
						label={messages.notSignedIn}
						onToggle={() => setRestOpen(!restOpen)}
						open={restOpen}
					/>
					{!restOpen
						? null
						: listing.rest.map((group) => (
								<ProviderFold
									count={group.models.length}
									group={group}
									key={group.provider}
									onToggle={() => setOpen(flipped(open, group.provider ?? ""))}
									open={open.has(group.provider ?? "")}
								>
									<ValueRow
										control={
											<ButtonLink density="compact" hierarchy="secondary" href={props.providersHref}>
												{messages.signIn}
											</ButtonLink>
										}
										label={<span className={styles.mark}>{messages.signInFor(group.providerLabel)}</span>}
									/>
									{group.models.slice(0, FOLD_SHOWN).map((model) => (
										<ValueRow key={model.key} label={model.info.name} />
									))}
								</ProviderFold>
							))}
				</RowList>
			)}
		</>
	);
}

/** `set` with `value` in it if it was out, out of it if it was in. */
function flipped(set: ReadonlySet<string>, value: string): ReadonlySet<string> {
	const next = new Set(set);
	if (!next.delete(value)) next.add(value);
	return next;
}

/** A provider's fold, and under it while open what the caller draws. */
function ProviderFold({
	group,
	count,
	description,
	open,
	onToggle,
	children,
}: {
	group: ModelGroup;
	count: number;
	description?: string;
	open: boolean;
	onToggle: () => void;
	children: ReactNode;
}) {
	return (
		<>
			{/* How many of them are on says more than how many there are; while all are, the count alone. */}
			<FoldRow
				count={description === undefined ? count : undefined}
				description={description}
				label={group.providerLabel}
				onToggle={onToggle}
				open={open}
			/>
			{open ? <Folded of={group.provider ?? ""}>{children}</Folded> : null}
		</>
	);
}

/**
 * One model's row: its name (its provider under it where the list mixes providers), then at its end whether it is the
 * default and the level it starts at, its place in the cycle where it has one (`at`), its menu, and its switch. A
 * model of a provider that isn't signed in has no controls. Memoized: a change of one model renders one row.
 */
const ModelRow = memo(function ModelRow({
	model,
	on,
	isDefault,
	level,
	showProvider,
	at,
	last,
	acts,
}: {
	model: ListedModel;
	on: boolean;
	isDefault: boolean;
	level: ThinkingLevel | undefined;
	showProvider: boolean;
	/** Its place in the cycle's list, where the row stands in it. */
	at: number | undefined;
	last: boolean | undefined;
	acts: Acts;
}) {
	const { info } = model;
	const key = keyOf(info);
	const marks = [
		isDefault ? messages.isDefault : undefined,
		level === undefined ? undefined : modelMessages.level(level),
	]
		.filter((mark) => mark !== undefined)
		.join(" · ");
	if (!info.available)
		return <ValueRow description={showProvider ? model.providerLabel : undefined} label={info.name} />;
	return (
		<ValueRow
			control={
				<span className={styles.controls} data-model-row={key}>
					{marks === "" ? null : <span className={styles.mark}>{marks}</span>}
					{at === undefined ? null : (
						<>
							<IconButton
								aria-label={messages.earlier(info.name)}
								disabled={at === 0}
								focusableWhenDisabled
								onClick={() => acts.move(key, -1)}
							>
								<ArrowUpwardIcon />
							</IconButton>
							<IconButton
								aria-label={messages.later(info.name)}
								disabled={last === true}
								focusableWhenDisabled
								onClick={() => acts.move(key, 1)}
							>
								<ArrowDownwardIcon />
							</IconButton>
						</>
					)}
					<ModelMenu acts={acts} isDefault={isDefault} level={level} model={model} />
					<Switch.Root
						aria-label={messages.inCycle(info.name)}
						checked={on}
						onCheckedChange={() => acts.toggle(key)}
					>
						<Switch.Thumb />
					</Switch.Root>
				</span>
			}
			description={showProvider ? model.providerLabel : undefined}
			label={info.name}
		/>
	);
});

/** A model's ⋯: make it the default, and the level it starts thinking at where it thinks at more than one. */
function ModelMenu({
	model,
	isDefault,
	level,
	acts,
}: {
	model: ListedModel;
	isDefault: boolean;
	level: ThinkingLevel | undefined;
	acts: Acts;
}) {
	const { thinkingLevels } = model.info;
	const check = <CheckIcon />;
	return (
		<Menu.Root>
			<Menu.Trigger render={<IconButton aria-label={messages.more(model.info.name)} />}>
				<MoreHorizIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						<Menu.Item disabled={isDefault} onClick={() => acts.setDefault(model)}>
							{messages.setDefault}
						</Menu.Item>
						{thinkingLevels.length < 2 ? null : (
							<>
								<Menu.Separator />
								<Menu.Group>
									<Menu.GroupLabel>{messages.startsAt}</Menu.GroupLabel>
									<Menu.Item
										aria-checked={level === undefined}
										endAdornment={level === undefined ? check : undefined}
										onClick={() => acts.setLevel(model, null)}
										role="menuitemradio"
									>
										{messages.generalLevel}
									</Menu.Item>
									{thinkingLevels.map((each) => (
										<Menu.Item
											aria-checked={each === level}
											endAdornment={each === level ? check : undefined}
											key={each}
											onClick={() => acts.setLevel(model, each)}
											role="menuitemradio"
										>
											{modelMessages.level(each)}
										</Menu.Item>
									))}
								</Menu.Group>
							</>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
