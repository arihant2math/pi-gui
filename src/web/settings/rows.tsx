// From Pi Roam (apps/roam/plugins/things/rows.tsx, its props from src/things/row-tokens.ts): plain props (no
// tokens, test hooks, ⋯ of a row or indent), a row that writes saves through `useWrite` and says a refusal under
// itself, `InputRow` keeps the edit and saves it when left, `ChoiceRow` is a segmented control, a phone's pick sheet
// is Elanor's `Drawer` drawn here, and `LoadFailed` is new.
//
// The rows a settings list is made of, on one grid (the icon column, the label at the start, the end), a row 40 px
// tall on a desktop and 48 px on a phone, a full-width separator under each. Every section of the settings modal
// draws only these, so they all look alike. Groups are a heading and room above it, never a box.
// - `RowList`: the list a group of rows sits in; `RowHeading`, a group's small heading above it.
// - `SwitchRow`: a label (a muted line under it with `description`) and a switch; a press anywhere on the row turns
//   it. `CheckRow`: the same with a checkbox, for one of several things chosen.
// - `ChoiceRow`: a label and a short fixed choice, all of its values in sight (Theme: System, Light, Dark).
// - `PickRow`: a label and the chosen value; a press opens the values (the chosen one checked): a menu on a wide
//   viewport, a small sheet on a phone.
// - `InputRow`: a label and a text field at the end, typed in place; it saves when left or on Enter, and Escape
//   takes the edit back.
// - `ValueRow`: a label and its value at the end; with `onChoose` the whole row is a button ending with ›, with
//   `href` a link; with `control`, a control of the caller's stands at the end instead (a stepper, a model picker's
//   trigger, a `ConfirmPopover` around a Remove… button), its refusal under the row with `refused`.
// - `TextRow`: a text of up to two lines (all of it with `whole`), muted; with `onChoose` the row opens its editor.
// - `ActionRow`: an action with its icon, in the link colour (`danger`: the danger colour; `plain`: the text's, one
//   of a menu's items), the whole row its button or its link.
// - `RowSheet`: a phone's small sheet from the bottom, a title over rows: a `PickRow`'s values, a row's menu.
// - `FoldRow`: folds the rows the caller draws below it open in place.
// - `RowNote`: a muted line between rows: what a group is for, "Loading…", "No servers yet."
// - `SearchField`: the one search above a long list.
// - `LoadFailed`: a list that couldn't load: why, and Retry.
// - `BrokenFile`: a settings file pi couldn't read: why, and its path with Copy.
// A row that writes takes the write as `onChange` or `onPick` and saves at once, never through a Save button. The
// write may answer a promise: the row shows the new value while it is out, and a rejection's words under itself
// ("Couldn't save the setting. Permission denied."), so reject with words a person can read. Settle the promise once the
// value given to the row shows the change.

import { CheckIcon } from "@earendil-works/elanor-icons-react/check";
import { ChevronRightIcon } from "@earendil-works/elanor-icons-react/chevron-right";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { ExpandLessIcon } from "@earendil-works/elanor-icons-react/expand-less";
import { ExpandMoreIcon } from "@earendil-works/elanor-icons-react/expand-more";
import {
	Button,
	Checkbox,
	CopyButton,
	type DrawerPopupProps,
	IconButton,
	Input,
	Search,
	SegmentedControl,
	Switch,
} from "@earendil-works/elanor-react";
import {
	type ComponentType,
	type CSSProperties,
	type ReactElement,
	type ReactNode,
	useId,
	useRef,
	useState,
} from "react";
import { isImeKey } from "../commands/key-events.ts";
import { ErrorLine } from "../kit/error-line.tsx";
import { Drawer, Menu } from "../kit/overlays.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { messages } from "./messages.ts";
import styles from "./rows.module.css";
import { useWrite } from "./use-write.ts";

/** A list of rows. */
export function RowList({ children }: { children: ReactNode }) {
	return <ul className={styles.list}>{children}</ul>;
}

/** A group's heading, above its `RowList`. */
export function RowHeading({ children }: { children: ReactNode }) {
	return <h3 className={styles.heading}>{children}</h3>;
}

/** What a `RowNote` takes. */
export interface RowNoteProps {
	children: ReactNode;
	Icon?: ComponentType;
	/** A control at its end. */
	end?: ReactNode;
}

/** A muted line: a description above a group's rows, or a line of its own (`Icon` before it). */
export function RowNote({ children, Icon, end }: RowNoteProps) {
	return (
		<div className={styles.note} data-end={end === undefined ? undefined : ""}>
			{Icon === undefined ? null : (
				<span className={styles.noteIcon}>
					<Icon />
				</span>
			)}
			<span className={styles.noteText}>{children}</span>
			{end}
		</div>
	);
}

/** A list that couldn't load: why ("Couldn't load the servers."), and Retry at the start. */
export function LoadFailed({ text, onRetry }: { text: string; onRetry: () => void }) {
	return (
		<div className={styles.failed}>
			<ErrorLine text={text} />
			<Button hierarchy="secondary" onClick={onRetry}>
				{messages.retry}
			</Button>
		</div>
	);
}

/** A settings file pi couldn't read: what that means and why, and its path, `shown` as people write it, with Copy. */
export function BrokenFile({ text, path, shown }: { text: string; path: string; shown: string }) {
	return (
		<div className={styles.broken} data-broken-file="">
			<ErrorLine text={text} />
			<span className={styles.brokenPath}>
				{shown}
				<CopyButton aria-label={messages.copyPath} value={path} />
			</span>
		</div>
	);
}

/** One row's item and its grid (the icon column only with `Icon`), a refusal under it. */
function Item({
	Icon,
	children,
	as,
	href,
	onClick,
	disabled,
	busy,
	tone,
	expanded,
	current,
	text,
	wholeLabel,
	refused,
}: {
	Icon: ComponentType | undefined;
	children: ReactNode;
	/** A button (pressed: `onClick`), a link (to `href`), or neither. */
	as: "div" | "button" | "link";
	href?: string;
	onClick?: () => void;
	disabled?: boolean;
	/** A button whose act is out. */
	busy?: boolean;
	tone?: "action" | "danger";
	/** A button folding rows open: whether they are (`aria-expanded`). */
	expanded?: boolean;
	current?: boolean;
	/** A text row: its text takes the row, two lines of it or the whole. */
	text?: "clamped" | "whole";
	/** Its label wraps beside the end instead of being cut. */
	wholeLabel?: boolean;
	refused?: string;
}) {
	const narrow = useNarrowViewport();
	const shared = {
		className: styles.row,
		"data-narrow": narrow ? "" : undefined,
		"data-iconless": Icon === undefined ? "" : undefined,
		"data-tone": tone,
		"data-current": current === true ? "" : undefined,
		"aria-current": current === true ? ("true" as const) : undefined,
		"data-text": text === undefined ? undefined : "",
		"data-whole": text === "whole" ? "" : undefined,
		"data-whole-label": wholeLabel === true ? "" : undefined,
	};
	const content = (
		<>
			{Icon === undefined ? null : (
				<span className={styles.icon}>
					<Icon />
				</span>
			)}
			{children}
		</>
	);
	return (
		<li className={styles.item}>
			{as === "button" ? (
				<button
					{...shared}
					aria-busy={busy}
					aria-expanded={expanded}
					disabled={disabled}
					onClick={onClick}
					type="button"
				>
					{content}
				</button>
			) : as === "link" ? (
				<a {...shared} href={href}>
					{content}
				</a>
			) : (
				<div {...shared}>{content}</div>
			)}
			<ErrorLine text={refused} />
		</li>
	);
}

/**
 * A row's label, with its muted line under it when given; `id`, the label's (what names a control of the row's; the
 * line's is `<id>-description`).
 */
function Label({ label, description, id }: { label: ReactNode; description: ReactNode | undefined; id?: string }) {
	if (description === undefined)
		return (
			<span className={styles.label} id={id}>
				{label}
			</span>
		);
	return (
		<span className={styles.labelLines}>
			<span className={styles.label} id={id}>
				{label}
			</span>
			<span className={styles.description} id={id === undefined ? undefined : `${id}-description`}>
				{description}
			</span>
		</span>
	);
}

/** What a `SwitchRow` and a `CheckRow` take. */
export interface ToggleRowProps {
	label: ReactNode;
	/** A muted line under the label saying what it means. */
	description?: ReactNode;
	checked: boolean;
	/** Saves the new state; a rejection's words show under the row. */
	onChange: (checked: boolean) => unknown;
	/** Shown, never turned: a setting decided elsewhere. */
	disabled?: boolean;
}

/** A label and a switch, the whole row its label. */
export function SwitchRow({
	label,
	description,
	checked,
	onChange,
	disabled,
	Icon,
}: ToggleRowProps & { Icon?: ComponentType }) {
	const id = useId();
	const save = useWrite(onChange);
	return (
		<Item as="div" Icon={Icon} refused={save.refused}>
			<label className={styles.switchLabel} htmlFor={id}>
				<Label description={description} label={label} />
				<Switch.Root
					checked={save.asked?.value ?? checked}
					disabled={disabled}
					id={id}
					onCheckedChange={(on) => void save.write(on)}
				>
					<Switch.Thumb />
				</Switch.Root>
			</label>
		</Item>
	);
}

/** A label and a checkbox at the end, the whole row its label. */
export function CheckRow({ label, description, checked, onChange, disabled }: ToggleRowProps) {
	const id = useId();
	const save = useWrite(onChange);
	return (
		<Item as="div" Icon={undefined} refused={save.refused}>
			<label className={styles.switchLabel} htmlFor={id}>
				<Label description={description} label={label} />
				<Checkbox.Root
					checked={save.asked?.value ?? checked}
					disabled={disabled}
					id={id}
					onCheckedChange={(on) => void save.write(on)}
				>
					<Checkbox.Indicator />
				</Checkbox.Root>
			</label>
		</Item>
	);
}

/** What a `ValueRow` takes. */
export interface ValueRowProps {
	label: ReactNode;
	/** A muted line under the label saying what it means. */
	description?: ReactNode;
	/** The value's words, at the row's end; they ellipsize before the label does. */
	value?: ReactNode;
	/** A control of the caller's at the end, in the value's place. Never with `onChoose` or `href`. */
	control?: ReactNode;
	/** Why the control's write was refused, shown under the row. */
	refused?: string;
	/** Makes the whole row a button ending with ›: it opens something. Never with `href`. */
	onChoose?: () => void;
	/** Makes the whole row a link ending with ›. Never with `onChoose`. */
	href?: string;
	/** Shows the whole label, on as many lines as it takes beside the end, never cut. Never with `Icon`. */
	wholeLabel?: boolean;
	Icon?: ComponentType;
}

/** A label and its value, or a control of the caller's, at the end (see the file's head). */
export function ValueRow({
	label,
	description,
	value,
	control,
	refused,
	onChoose,
	href,
	wholeLabel,
	Icon,
}: ValueRowProps) {
	return (
		<Item
			as={href !== undefined ? "link" : onChoose === undefined ? "div" : "button"}
			href={href}
			Icon={Icon}
			onClick={onChoose}
			refused={refused}
			wholeLabel={wholeLabel}
		>
			<Label description={description} label={label} />
			<span className={styles.end} data-control={control === undefined ? undefined : ""}>
				{control ?? <span className={styles.value}>{value}</span>}
				{onChoose === undefined && href === undefined ? null : <ChevronRightIcon />}
			</span>
		</Item>
	);
}

/** One value a `PickRow` or a `ChoiceRow` offers. */
export interface RowOption<V extends string> {
	value: V;
	label: string;
}

/** What a `PickRow` and a `ChoiceRow` take: their values are `V`s. */
export interface PickRowProps<V extends string> {
	label: ReactNode;
	/** A muted line under the label saying what it means. */
	description?: ReactNode;
	options: RowOption<V>[];
	value: V;
	/** Saves the picked value; a rejection's words show under the row. */
	onPick: (value: V) => unknown;
}

/** A label and a short fixed choice at its end, every value in sight: a segmented control. Two to five values. */
export function ChoiceRow<V extends string>({ label, description, options, value, onPick }: PickRowProps<V>) {
	const id = useId();
	const save = useWrite(onPick);
	const shown = save.asked?.value ?? value;
	return (
		<Item as="div" Icon={undefined} refused={save.refused}>
			<Label description={description} id={id} label={label} />
			<span className={styles.end} data-control="">
				<SegmentedControl.Root<V>
					aria-describedby={description === undefined ? undefined : `${id}-description`}
					aria-labelledby={id}
					className={styles.choice}
					density="compact"
					onValueChange={([picked]) => {
						// A press on the chosen one clears Elanor's selection; the row keeps it.
						if (picked !== undefined && picked !== shown) void save.write(picked);
					}}
					value={[shown]}
				>
					{options.map((option) => (
						<SegmentedControl.Item key={option.value} value={option.value}>
							{option.label}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
			</span>
		</Item>
	);
}

/**
 * A label and the chosen value's label; a press opens `options` (the chosen one checked) and a pick is saved at once:
 * a menu on a wide viewport, a small sheet on a phone. `placeholder` shows while no option is `value`.
 */
export function PickRow<V extends string>({
	label,
	description,
	options,
	value,
	placeholder,
	onPick,
}: PickRowProps<V> & { placeholder?: string }) {
	const narrow = useNarrowViewport();
	const save = useWrite(onPick);
	const chosen = save.asked?.value ?? value;
	const pick = (picked: V) => {
		if (picked !== chosen) void save.write(picked);
	};
	const face = (
		<>
			<Label description={description} label={label} />
			<span className={styles.end}>
				<span className={styles.value}>
					{options.find((option) => option.value === chosen)?.label ?? placeholder}
				</span>
				<ChevronRightIcon />
			</span>
		</>
	);
	return (
		<li className={styles.item}>
			{narrow ? (
				<PickSheet chosen={chosen} face={face} label={label} onPick={pick} options={options} />
			) : (
				<PickMenu chosen={chosen} face={face} onPick={pick} options={options} />
			)}
			<ErrorLine text={save.refused} />
		</li>
	);
}

/** What both of a `PickRow`'s forms take: the row's face (what is pressed), the values and the chosen one. */
interface PickFormProps<V extends string> {
	face: ReactNode;
	options: RowOption<V>[];
	chosen: V;
	onPick: (value: V) => void;
}

/** A wide viewport's `PickRow`: the row opens a menu of the values. */
function PickMenu<V extends string>({ face, options, chosen, onPick }: PickFormProps<V>) {
	return (
		<Menu.Root>
			<Menu.Trigger render={<button className={styles.row} data-iconless="" type="button" />}>{face}</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						{options.map((option) => (
							<Menu.Item
								aria-checked={option.value === chosen}
								endAdornment={option.value === chosen ? <CheckIcon /> : undefined}
								key={option.value}
								onClick={() => onPick(option.value)}
								role="menuitemradio"
							>
								{option.label}
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * A phone's `PickRow`: the row opens a small sheet from the bottom, titled by the label, one row per value (✓ on the
 * chosen one); a pick closes it.
 */
function PickSheet<V extends string>({
	face,
	label,
	options,
	chosen,
	onPick,
}: PickFormProps<V> & { label: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<RowSheet
			onOpenChange={setOpen}
			open={open}
			title={label}
			trigger={
				<button className={styles.row} data-iconless="" data-narrow="" type="button">
					{face}
				</button>
			}
		>
			{options.map((option) => (
				<Item
					as="button"
					current={option.value === chosen}
					Icon={undefined}
					key={option.value}
					onClick={() => {
						setOpen(false);
						onPick(option.value);
					}}
				>
					<Label description={undefined} label={option.label} />
					<span className={styles.end}>{option.value === chosen ? <CheckIcon /> : null}</span>
				</Item>
			))}
		</RowSheet>
	);
}

/** What a `RowSheet` takes. */
export interface RowSheetProps {
	/** What its rows are of: a row's label, a session's name. */
	title: ReactNode;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** The control that opens it, where it has one of its own. */
	trigger?: ReactElement;
	/** Where the focus goes as it closes, where that is not back to what opened it. */
	finalFocus?: DrawerPopupProps["finalFocus"];
	/** Its rows. */
	children: ReactNode;
}

/**
 * A phone's small sheet from the bottom, sized to its rows under its title. Its popup is a modal command scope, as a
 * menu's.
 */
export function RowSheet({ title, open, onOpenChange, trigger, finalFocus, children }: RowSheetProps) {
	return (
		<Drawer.Root onOpenChange={onOpenChange} open={open}>
			{trigger === undefined ? null : <Drawer.Trigger render={trigger} />}
			<Drawer.Portal>
				<Drawer.Backdrop />
				<Drawer.Viewport>
					<Drawer.Popup className={styles.sheet} data-row-sheet="" finalFocus={finalFocus}>
						<span aria-hidden className={styles.handle} />
						<Drawer.Title className={styles.sheetTitle}>{title}</Drawer.Title>
						<RowList>{children}</RowList>
					</Drawer.Popup>
				</Drawer.Viewport>
			</Drawer.Portal>
		</Drawer.Root>
	);
}

/** What an `InputRow` takes. */
export interface InputRowProps {
	label: ReactNode;
	/** A muted line under the label saying what it means. */
	description?: ReactNode;
	/** The saved text. */
	value: string;
	/** Saves the edited text, when the field is left or on Enter; a rejection's words show under the row. */
	onChange: (value: string) => unknown;
	placeholder?: string;
	/** Masked while typed. */
	secret?: boolean;
	/** A number's short field, with what it counts in beside it ("s"). */
	numeric?: boolean;
	unit?: string;
}

/**
 * A label and Elanor's text field at its end: a short one for a number, its unit inside it at the end. The edit is saved when the field is left or on Enter; Escape
 * takes it back. A refused edit stays in the field, to be mended or taken back.
 */
export function InputRow({
	label,
	description,
	value,
	onChange,
	placeholder,
	secret = false,
	numeric = false,
	unit,
}: InputRowProps) {
	const id = useId();
	const save = useWrite(onChange);
	// The edit in hand; none: the field shows the saved text.
	const [draft, setDraft] = useState<string>();
	const commit = async () => {
		if (draft === undefined) return;
		if (draft === value) {
			// Typed back to the saved text: the edit is gone, and a refusal was about it.
			setDraft(undefined);
			save.forget();
			return;
		}
		// Typed on while the write was out: that edit is still in hand.
		if (await save.write(draft)) setDraft((now) => (now === draft ? undefined : now));
	};
	return (
		<Item as="div" Icon={undefined} refused={save.refused}>
			<label className={styles.inputLabel} htmlFor={id}>
				<Label description={description} label={label} />
			</label>
			<span
				className={styles.field}
				data-numeric={numeric ? "" : undefined}
				style={unit === undefined ? undefined : ({ "--unit-length": unit.length } as CSSProperties)}
			>
				<Input
					aria-describedby={unit === undefined ? undefined : `${id}-unit`}
					aria-invalid={save.refused === undefined ? undefined : true}
					autoComplete="off"
					className={styles.input}
					id={id}
					inputMode={numeric ? "decimal" : undefined}
					onBlur={commit}
					onKeyDown={(event) => {
						if (isImeKey(event.nativeEvent)) return;
						if (event.key === "Enter") void commit();
						if (event.key !== "Escape" || draft === undefined) return;
						// The edit goes first; another Escape closes what the row is in.
						event.preventDefault();
						event.stopPropagation();
						setDraft(undefined);
						save.forget();
					}}
					onValueChange={setDraft}
					placeholder={placeholder}
					type={secret ? "password" : "text"}
					value={draft ?? value}
				/>
				{unit === undefined ? null : (
					<span className={styles.unit} id={`${id}-unit`}>
						{unit}
					</span>
				)}
			</span>
		</Item>
	);
}

/** What a `TextRow` takes. */
export interface TextRowProps {
	text: string;
	/** What it says while there is no text. */
	empty: string;
	/** Makes the whole row a button ending with ›: it opens the text's editor. */
	onChoose?: () => void;
	/** Shows the whole text, on as many lines as it takes (a path, which must never be cut), not its first two. */
	whole?: boolean;
}

/** A text of up to two lines (all of it with `whole`), muted, broken anywhere a word doesn't fit. */
export function TextRow({ text, empty, onChoose, whole }: TextRowProps) {
	return (
		<Item
			as={onChoose === undefined ? "div" : "button"}
			Icon={undefined}
			onClick={onChoose}
			text={whole === true ? "whole" : "clamped"}
		>
			<span className={styles.text}>{text === "" ? empty : text}</span>
			{onChoose === undefined ? <span /> : <ChevronRightIcon className={styles.chevron} />}
		</Item>
	);
}

/** What an `ActionRow` takes: a press (`onChoose`) or a place (`href`), never both. */
export type ActionRowProps = (
	| { href: string; onChoose?: never; disabled?: never }
	| {
			href?: never;
			/** Runs the action; a rejection's words show under the row. A second press waits for the first. */
			onChoose: () => unknown;
			disabled?: boolean;
	  }
) & {
	/** Ends in "…" when it asks for more before it acts. */
	label: ReactNode;
	Icon?: ComponentType;
	/** In the danger colour: it removes or deletes. */
	danger?: boolean;
	/** In the text's colour: one of a menu's items. */
	plain?: boolean;
};

/**
 * An action: its icon, its label in the link colour (the danger colour with `danger`, the text's with `plain`); the
 * whole row its control.
 */
export function ActionRow({ label, Icon, onChoose, href, danger, plain, disabled }: ActionRowProps) {
	const act = useWrite<void>(() => onChoose?.());
	const busy = act.asked !== undefined;
	return (
		<Item
			as={href === undefined ? "button" : "link"}
			busy={busy}
			disabled={disabled}
			href={href}
			Icon={Icon}
			onClick={() => {
				if (!busy) void act.write();
			}}
			refused={act.refused}
			tone={danger === true ? "danger" : plain === true ? undefined : "action"}
		>
			<span className={styles.label}>{label}</span>
			<span />
		</Item>
	);
}

/** What a `FoldRow` takes. */
export interface FoldRowProps {
	label: ReactNode;
	/** A muted line under the label saying what it means. */
	description?: ReactNode;
	/** How many rows it folds, shown while folded: the number, or the number with its noun. */
	count?: number | string;
	open: boolean;
	onToggle: () => void;
	/** Shows the whole label, on as many lines as it takes beside the end, never cut. Never with `Icon`. */
	wholeLabel?: boolean;
	Icon?: ComponentType;
}

/**
 * A row folding the rows below it open in place, the whole row its button: its label, then at its end their count
 * while folded and ▾, or ▴ while open. The rows it folds are the caller's, drawn after it while `open`.
 */
export function FoldRow({ label, description, count, open, onToggle, wholeLabel, Icon }: FoldRowProps) {
	return (
		<Item as="button" expanded={open} Icon={Icon} onClick={onToggle} wholeLabel={wholeLabel}>
			<Label description={description} label={label} />
			<span className={styles.end}>
				{open || count === undefined ? null : <span className={styles.value}>{count}</span>}
				{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
			</span>
		</Item>
	);
}

/** What a `SearchField` takes. */
export interface SearchFieldProps {
	/** What it searches, also its name: "Search commands". */
	placeholder: string;
	value: string;
	/** Gets each keystroke's text. */
	onChange: (value: string) => void;
}

/** The one search field above a list: full width, cleared by its × or by Escape. */
export function SearchField({ placeholder, value, onChange }: SearchFieldProps) {
	const input = useRef<HTMLInputElement>(null);
	const clear = () => {
		onChange("");
		input.current?.focus();
	};
	return (
		// Room for the field's focus ring: a scrolling body would cut it at the top.
		<div className={styles.search}>
			<Search
				aria-label={placeholder}
				endAdornment={
					value === "" ? undefined : (
						<IconButton aria-label={messages.clearSearch} onClick={clear}>
							<CloseIcon />
						</IconButton>
					)
				}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || value === "" || isImeKey(event.nativeEvent)) return;
					// The text goes first; another Escape closes what the field is in.
					event.preventDefault();
					event.stopPropagation();
					clear();
				}}
				onValueChange={onChange}
				placeholder={placeholder}
				ref={input}
				value={value}
			/>
		</div>
	);
}
