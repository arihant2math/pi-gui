// From Pi Roam (apps/roam/plugins/chrome/me-modal-route.tsx): the sections come from this page's registry
// (sections.ts), the one shown from the address (`?settings=<id>`), and its head is the word Settings (no person, no
// Sign out).
//
// The settings modal, over whatever screen shows while the address names it. On a desktop a modal of one size
// whatever its section: the sections in a side navigation at its start, the chosen one beside them under its title
// and the close button, the chosen section's link focused as it opens. On a phone a sheet at the window's height, in
// pages: the list of sections, then a section with Back to them. The section is the address's, chosen in place (the
// modal is one history entry), so a reload, a copied link and a change of width keep it. A section that throws shows
// that in its place; the modal around it stays.

import { ArrowBackIcon } from "@earendil-works/elanor-icons-react/arrow-back";
import { CloseIcon } from "@earendil-works/elanor-icons-react/close";
import { Drawer, Heading, IconButton, Modal, SideNavigation } from "@earendil-works/elanor-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { hrefOf, type Route, type Router, usePlace, useRouter } from "../app/router.ts";
import { ViewBoundary } from "../app/view-boundary.tsx";
import { ScopeContext, useScope } from "../commands/scope.ts";
import { useNarrowViewport } from "../kit/viewport.ts";
import { messages } from "./messages.ts";
import { RowHeading, RowList, ValueRow } from "./rows.tsx";
import { type SectionGroup, type SettingsSection, sectionGroups, settingsSections, shownSection } from "./sections.ts";
import styles from "./settings-modal.module.css";

/** The settings modal over every registered section; mounted once, at the page's root. */
export function SettingsModal(): ReactNode {
	return <SettingsModalView sections={settingsSections()} />;
}

/** The settings modal over `sections`: open while the address names a section (see the file's head). */
export function SettingsModalView({ sections }: { sections: SettingsSection[] }): ReactNode {
	const place = usePlace();
	const router = useRouter();
	const narrow = useNarrowViewport();
	if (place.settings === undefined) return null;
	const form = {
		groups: sectionGroups(sections),
		shown: shownSection(sections, place.settings, narrow),
		route: place.route,
		router,
	};
	return narrow ? <PhoneSettings {...form} /> : <DesktopSettings {...form} />;
}

/** What both forms take: the sections by group, the one shown (none: a phone's list), and where the page is. */
interface FormProps {
	groups: SectionGroup[];
	shown: SettingsSection | undefined;
	route: Route;
	router: Router;
}

/** A section's icon, where it has one. */
function iconOf(section: SettingsSection): ReactNode {
	const Icon = section.icon;
	return Icon === undefined ? undefined : <Icon />;
}

/** A desktop's form (see the file's head). */
function DesktopSettings({ groups, shown, route, router }: FormProps) {
	const heading = useId();
	// The chosen section's link: the focus goes there as the modal opens (also after a reload on a section).
	const active = useRef<HTMLAnchorElement>(null);
	// A modal command scope on its popup: a key pressed inside never runs a command of the screen under it.
	const { scope, ref } = useScope({ modal: true });
	const links = (sections: SettingsSection[]) => (
		<SideNavigation.List>
			{sections.map((section) => (
				<SideNavigation.Item key={section.id}>
					<SideNavigation.Link
						active={section === shown}
						href={hrefOf(route, section.id)}
						iconStart={iconOf(section)}
						ref={section === shown ? active : undefined}
					>
						{section.title}
					</SideNavigation.Link>
				</SideNavigation.Item>
			))}
		</SideNavigation.List>
	);
	return (
		<Modal.Root
			onOpenChange={(open) => {
				if (!open) router.closeOverlay();
			}}
			open
		>
			<Modal.Portal>
				<Modal.Backdrop variant="blur" />
				<Modal.Viewport>
					<Modal.Popup className={styles.modal} data-settings="modal" initialFocus={active} ref={ref}>
						<ScopeContext value={scope}>
							<div className={styles.nav}>
								<Modal.Title className={styles.title}>{messages.settings}</Modal.Title>
								<SideNavigation.Root aria-label={messages.sections}>
									{groups.map((group) =>
										group.heading === undefined ? (
											// The unnamed group's room below it, as a named group's.
											<SideNavigation.Group key="">{links(group.sections)}</SideNavigation.Group>
										) : (
											<SideNavigation.Group key={group.heading}>
												<SideNavigation.GroupLabel>{group.heading}</SideNavigation.GroupLabel>
												{links(group.sections)}
											</SideNavigation.Group>
										),
									)}
								</SideNavigation.Root>
							</div>
							{/* A section of its own scroll, at its top when another is chosen. */}
							<div className={styles.pane} key={shown?.id}>
								<div className={styles.paneHead}>
									{shown === undefined ? null : (
										<Heading className={styles.sectionTitle} id={heading} level={3}>
											{shown.title}
										</Heading>
									)}
									<Modal.Close render={<IconButton aria-label={messages.close} density="default" />}>
										<CloseIcon />
									</Modal.Close>
								</div>
								{shown === undefined ? null : (
									<section
										aria-labelledby={heading}
										className={styles.paneBody}
										data-settings-section={shown.id}
									>
										<Body section={shown} />
									</section>
								)}
							</div>
						</ScopeContext>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

/**
 * A phone's form: a sheet at the window's height in pages. Its bar: Back at its start on a section's page (in place,
 * to the list), the page's title in its middle, Close at its end. A page comes in from the side it goes to.
 */
function PhoneSettings({ groups, shown, route, router }: FormProps) {
	const depth = shown === undefined ? 0 : 1;
	// Which way the page shown came: deeper (from the end), back (from under), or not moving (the sheet opened).
	const [motion, setMotion] = useState<{ depth: number; way: "on" | "back" | "still" }>({ depth, way: "still" });
	if (motion.depth !== depth) setMotion({ depth, way: depth > motion.depth ? "on" : "back" });
	const { scope, ref } = useScope({ modal: true });
	return (
		<Drawer.Root
			onOpenChange={(open) => {
				if (!open) router.closeOverlay();
			}}
			open
		>
			<Drawer.Portal>
				<Drawer.Backdrop />
				<Drawer.Viewport>
					<Drawer.Popup className={styles.sheet} data-settings="sheet" ref={ref}>
						<ScopeContext value={scope}>
							<div className={styles.sheetBar}>
								{shown === undefined ? null : (
									<IconButton
										aria-label={messages.back}
										className={styles.touch}
										onClick={() => router.go(hrefOf(route, ""))}
									>
										<ArrowBackIcon />
									</IconButton>
								)}
								<Drawer.Title className={styles.sheetTitle}>{shown?.title ?? messages.settings}</Drawer.Title>
								<Drawer.Close render={<IconButton aria-label={messages.close} className={styles.touch} />}>
									<CloseIcon />
								</Drawer.Close>
							</div>
							<div
								className={styles.page}
								data-motion={motion.way}
								data-settings-section={shown?.id ?? ""}
								key={shown?.id ?? ""}
							>
								{shown === undefined ? (
									groups.map((group) => (
										<section key={group.heading ?? ""}>
											{group.heading === undefined ? null : <RowHeading>{group.heading}</RowHeading>}
											<RowList>
												{group.sections.map((section) => (
													<ValueRow
														href={hrefOf(route, section.id)}
														Icon={section.icon}
														key={section.id}
														label={section.title}
													/>
												))}
											</RowList>
										</section>
									))
								) : (
									<Body section={shown} />
								)}
							</div>
						</ScopeContext>
					</Drawer.Popup>
				</Drawer.Viewport>
			</Drawer.Portal>
		</Drawer.Root>
	);
}

/** What a section draws, in a boundary of its own: a failing one leaves the modal. */
function Body({ section }: { section: SettingsSection }) {
	const Section = section.component;
	return (
		<div className={styles.body}>
			<ViewBoundary code={[section.id]}>
				<Section />
			</ViewBoundary>
		</div>
	);
}
