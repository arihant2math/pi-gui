// The footer's model picker (from Pi Roam's plugins/providers/model-picker.tsx, its toolbar look alone, over pi's
// models): Elanor's searchable dropdown behind a ghost trigger that shows the model's name. The scoped models stand
// first, then the rest by provider; the search ranks them fuzzily. A pick changes this session's model only; the
// model new sessions start on is marked, and making the one in use that default is an act of its own under the list
// (pi's Ctrl+S). A ghost trigger has no ▾ (Max's Composer spec, its footer's pickers): its fill under the pointer says
// it is a control.

import { Button, SearchableDropdown, Skeleton, SkeletonText } from "@earendil-works/elanor-react";
import { memo, useCallback, useImperativeHandle, useMemo, useState } from "react";
import type { ModelInfo } from "../../../../protocol/methods.ts";
import type { ModelRef } from "../../../../protocol/session.ts";
import { ErrorLine } from "../../../kit/error-line.tsx";
import { useModelDefaults } from "../../../models/defaults.ts";
import { errorText } from "../../../notices/notices.ts";
import { type Models, useModels } from "../../../stores/models.ts";
import { useServer } from "../../../transport/server.ts";
import { useFooterHost } from "../footer-host.ts";
import { defineFooterItem, type FooterItemProps } from "../footer-items.ts";
import { messages } from "../messages.ts";
import { isTouch } from "../touch.ts";
import styles from "./model-item.module.css";
import {
	groupedModels,
	type ListedModel,
	listedModels,
	type ModelGroup,
	modelKey,
	rankedModels,
} from "./model-list.ts";
import { useReturnFocus } from "./return-focus.ts";

const NO_ITEMS: readonly never[] = [];
const NO_GROUPS: readonly ModelGroup[] = [];

function ModelItem({ session, conversation, state }: FooterItemProps) {
	const server = useServer();
	const { model, routedModel, scopedModels } = state.session;
	const pick = useCallback(
		({ provider, id }: ModelInfo) =>
			server.call("session.setModel", { session, conversation, provider, id, persist: false }),
		[server, session, conversation],
	);
	// pi's placeholder for no model is a model whose provider is "unknown".
	const chosen = model?.provider === "unknown" ? undefined : model;
	// Before the session's host is up, its model is not known yet.
	if (!state.live && chosen === undefined) return <LoadingModel />;
	return <PickModel chosen={chosen} live={state.live} onPick={pick} routed={routedModel} scoped={scopedModels} />;
}

/** The trigger while the model isn't known, so the row keeps its height; inert. */
export function LoadingModel() {
	return (
		<SearchableDropdown.Root items={NO_ITEMS}>
			<SearchableDropdown.Trigger
				className={styles.model}
				data-model-picker="loading"
				density="compact"
				inert
				variant="ghost"
			>
				<Skeleton>{messages.modelSkeleton}</Skeleton>
			</SearchableDropdown.Trigger>
		</SearchableDropdown.Root>
	);
}

/** The model's trigger and its list; `onPick` takes the pick. The composer's handle may also open it as a tap does. */
export const PickModel = memo(function PickModel({
	chosen,
	routed,
	scoped,
	live,
	onPick,
}: {
	chosen: ModelRef | undefined;
	/** Under a virtual model: the model that answered last. */
	routed: ModelRef | undefined;
	scoped: readonly ModelRef[];
	live: boolean;
	onPick(model: ModelInfo): Promise<unknown>;
}) {
	const server = useServer();
	const host = useFooterHost();
	const offered = useModels();
	const focus = useReturnFocus(host.focus);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	// Base UI reads the pointer that pressed the trigger: after a tap it focuses the popup and keeps the focus there, so
	// the search, and with it a touch screen's keyboard, stays down. An open from code (the composer's Choose model)
	// has no press, and Base UI focuses the search; on a touch screen it opens as a tap does instead.
	const [asTap, setAsTap] = useState(false);
	useImperativeHandle(
		host.modelPicker,
		() => ({
			open: () => {
				setAsTap(isTouch());
				setQuery("");
				setOpen(true);
			},
		}),
		[],
	);
	// Listed anew with each change of the models, a model unchanged keeping its object: only its changed rows render.
	const [listing, setListing] = useState<{ offered: Models; listed: readonly ModelGroup[] }>({
		offered,
		listed: listedOf(offered, NO_GROUPS),
	});
	// React renders again at once with the new listing, before anything of this render shows.
	if (listing.offered !== offered) setListing({ offered, listed: listedOf(offered, listing.listed) });
	const { listed } = listing;
	const groups = useMemo(() => groupedModels(listed, scoped, chosen?.provider), [listed, scoped, chosen?.provider]);
	const all = useMemo(() => groups.flatMap((group) => group.models), [groups]);
	const ranked = useMemo(() => rankedModels(groups, query), [groups, query]);
	const chosenKey = chosen === undefined ? undefined : modelKey(chosen);
	const defaults = useModelDefaults();
	const saved = defaults.kind === "ready" ? defaults.defaults.model : undefined;
	const defaultKey = saved === undefined ? undefined : modelKey(saved);
	// Offered for the model in use while another is the default.
	const makeDefault =
		chosen === undefined || defaults.kind !== "ready" || chosenKey === defaultKey
			? undefined
			: () => {
					setOpen(false);
					server.call("global.setDefaultModel", { provider: chosen.provider, id: chosen.id }).then(
						() => focus.picked(messages.defaultModelSet(chosen.name)),
						(error) => host.fail(messages.defaultRefused(chosen.name, errorText(error))),
					);
				};
	const selected = useMemo(() => all.find((each) => each.key === chosenKey) ?? null, [all, chosenKey]);
	const routedName = routed === undefined || modelKey(routed) === chosenKey ? undefined : routed.name;
	// A session read from its file knows its model by its id alone: the list has the name.
	const chosenName = selected?.info.name ?? chosen?.name;
	return (
		<SearchableDropdown.Root
			// Enter takes the first result while typing, until another is highlighted.
			autoHighlight
			// Base UI's filter decides only whether an item matches, not the order: the search hands its ranked results.
			filteredItems={ranked ?? all}
			isItemEqualToValue={sameModel}
			items={all}
			itemToStringLabel={nameOf}
			onInputValueChange={setQuery}
			onOpenChange={(next, details) => {
				// Base UI's own open: its rule for the pointer that opened it.
				if (next) {
					setAsTap(false);
					setQuery("");
				}
				setOpen(next);
				if (!next) focus.closed(details.reason);
			}}
			onValueChange={(next: ListedModel | null) => {
				// Picking the current model again closes the list without asking.
				if (next === null || next.key === chosenKey) return;
				const { name } = next.info;
				onPick(next.info).then(
					() => focus.picked(messages.pickedModel(name, next.providerLabel)),
					(error) => host.fail(messages.modelRefused(name, errorText(error))),
				);
			}}
			open={open}
			value={selected}
		>
			<SearchableDropdown.Trigger
				aria-label={chosenName === undefined ? messages.chooseModel : messages.modelName(chosenName, routedName)}
				className={styles.model}
				data-model-picker="pick"
				density="compact"
				inert={!live}
				ref={focus.trigger}
				variant="ghost"
			>
				<span className={styles.name}>{chosenName ?? messages.chooseModel}</span>
				{routedName === undefined ? null : <span className={styles.routed}>{messages.routedTo(routedName)}</span>}
			</SearchableDropdown.Trigger>
			<SearchableDropdown.Portal>
				<SearchableDropdown.Positioner>
					<SearchableDropdown.Popup
						aria-label={messages.chooseModel}
						data-model-list=""
						finalFocus={focus.finalFocus}
						initialFocus={asTap ? focus.popup : undefined}
						// Base UI moves a focus on the popup into the search unless a tap opened it, and no prop tells it an
						// open from code counts as one: its escape hatch.
						onFocus={asTap ? (event) => event.preventBaseUIHandler() : undefined}
						ref={focus.popup}
					>
						<ModelList
							chosenName={chosen?.name}
							defaultKey={defaultKey}
							groups={groups}
							makeDefault={makeDefault}
							offered={offered}
							ranked={ranked}
						/>
					</SearchableDropdown.Popup>
				</SearchableDropdown.Positioner>
			</SearchableDropdown.Portal>
		</SearchableDropdown.Root>
	);
});

/** The available models of `offered` as the list has them; none until they are here. */
function listedOf(offered: Models, before: readonly ModelGroup[]): readonly ModelGroup[] {
	return offered.kind === "ready" ? listedModels(offered.models, offered.providerNames, before) : NO_GROUPS;
}

/** Two listed models are the same choice: one provider's one model. */
function sameModel(item: ListedModel, value: ListedModel): boolean {
	return item.key === value.key;
}

/** A listed model's text, for the list's accessible names. */
function nameOf(item: ListedModel): string {
	return item.info.name;
}

/**
 * The search, and the models: grouped before anything is typed, ranked while searching; each row names its provider
 * either way, since the list opens scrolled to the chosen row, its group's label out of sight. While the models are
 * on their way, lines in their place; where they couldn't be had or there are none, a sentence.
 */
function ModelList({
	offered,
	groups,
	ranked,
	defaultKey,
	chosenName,
	makeDefault,
}: {
	offered: Models;
	groups: readonly ModelGroup[];
	ranked: readonly ListedModel[] | undefined;
	/** The model new sessions start on. */
	defaultKey: string | undefined;
	chosenName: string | undefined;
	/** Makes the model in use the default; none where it is, or where there is no model. */
	makeDefault: (() => void) | undefined;
}) {
	if (offered.kind === "loading") {
		return (
			<div aria-busy className={styles.none} data-model-list-state="loading">
				<SkeletonText lines={3} />
			</div>
		);
	}
	if (offered.kind === "failed") {
		return (
			<div className={styles.none} data-model-list-state="failed">
				<ErrorLine text={messages.modelsNotLoaded} />
			</div>
		);
	}
	if (groups.length === 0) {
		return (
			<p className={styles.none} data-model-list-state="none">
				{messages.noModels}
			</p>
		);
	}
	return (
		<>
			<SearchableDropdown.InputGroup>
				<SearchableDropdown.Input aria-label={messages.searchModels} placeholder={messages.searchModels} />
			</SearchableDropdown.InputGroup>
			<SearchableDropdown.Empty>{messages.noModelsFound}</SearchableDropdown.Empty>
			<SearchableDropdown.List aria-label={messages.modelsTitle}>
				{ranked !== undefined
					? ranked.map((each) => <ModelRow isDefault={each.key === defaultKey} key={each.key} model={each} />)
					: groups.map((group) => {
							const rows = group.models.map((each) => (
								<ModelRow isDefault={each.key === defaultKey} key={each.key} model={each} />
							));
							// The scoped models stand first under no heading.
							return group.provider === undefined ? (
								<SearchableDropdown.Group key="">{rows}</SearchableDropdown.Group>
							) : (
								<SearchableDropdown.Group key={group.provider}>
									<SearchableDropdown.GroupLabel>{group.providerLabel}</SearchableDropdown.GroupLabel>
									{rows}
								</SearchableDropdown.Group>
							);
						})}
			</SearchableDropdown.List>
			{makeDefault === undefined || chosenName === undefined ? null : (
				<div className={styles.makeDefault}>
					<Button data-model-default="" density="compact" hierarchy="tertiary" onClick={makeDefault}>
						{messages.defaultOffer(chosenName)}
					</Button>
				</div>
			)}
		</>
	);
}

/**
 * A model's row: its name, its provider's name after it, the check. Memoized: its model is the same object for as long
 * as the models are, so a keystroke renders only the rows that came or went.
 */
const ModelRow = memo(function ModelRow({ model, isDefault }: { model: ListedModel; isDefault: boolean }) {
	return (
		<SearchableDropdown.Item className={styles.option} data-model={model.info.id} value={model}>
			{model.info.name}
			<span className={styles.provider}>
				{isDefault ? messages.providerAndDefault(model.providerLabel) : model.providerLabel}
			</span>
			<SearchableDropdown.ItemIndicator />
		</SearchableDropdown.Item>
	);
});

defineFooterItem({ id: "model", side: "start", order: 10, component: ModelItem });
