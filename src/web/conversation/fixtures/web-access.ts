// pi-web-access's tools at work, cut from a real pi session about QEMU's firmware in Debian: web access turned on, a
// search of two queries, fetches of several pages and of one, stored results read and searched, a fetch that failed,
// and a claim checked against sources (hand-written in the tool's shape), in the snapshot; then events in pi's
// order: an answer with a text and another search, which runs.

import {
	activity,
	ago,
	appended,
	assistant,
	callId,
	chain,
	clock,
	entries,
	events,
	snapshot,
	system,
	text,
	thinking,
	toolCall,
	toolResult,
	user,
	written,
} from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const t = clock(ago(150));

const TOOLS = ["web_search", "source_check", "fetch_content", "get_search_content"];

const enable = toolCall(callId("web-access enable"), "web_enable", {});

const QUERIES = ["debian qemu microvm bios-microvm.bin qboot.rom", "qemu-system-data bios-microvm.bin missing debian"];
const search = toolCall(callId("web-access search"), "web_search", { queries: QUERIES });
const found = `**Providers used:** Query 1: openai, exa; Query 2: openai, exa

## Query: "${QUERIES[0]}"

## OpenAI

For Debian QEMU **microvm**, these are two firmware choices:

- \`bios-microvm.bin\` is the simplified SeaBIOS firmware and is typically selected automatically for the microvm machine.
- \`qboot.rom\` is an even smaller boot ROM. Specify it explicitly with \`-bios\`. Debian’s QEMU source recognizes both filenames. ([sources.debian.org](https://sources.debian.org/src/qemu/1%3A5.2%2Bdfsg-11%2Bdeb11u3/hw/i386/microvm.c?utm_source=openai))

Example:

\`\`\`bash
qemu-system-x86_64 -M microvm -bios /usr/share/qemu/qboot.rom ...
\`\`\`

The exact installed path can vary by Debian package/build; check with \`dpkg -L qemu-system-x86 | grep -E 'bios-microvm|qboot'\`. QEMU lists both files among its firmware blobs. ([github.com](https://github.com/qemu/qemu/blob/master/pc-bios/meson.build?utm_source=openai))

## Exa

QEMU microvm is a special case of virtual machine (VMs), designed to be optimized for initialization speed and minimal resource use. The underlying concept of a microvm is based on giving up some capabilities of standard QEMU in order to reduce complexity and gain speed. Maybe - for your use-case - you do not need e.g. the hypervisor to be able to pretend to have a network card from the 90s, nor to emulate a CPU of a foreign architecture, nor live migrate with external I/O going on. In such case
Source: QEMU microvm ¶ (https://ubuntu.com/server/docs/explanation/virtualisation/qemu-microvm/)

#define MICROVM_QBOOT_FILENAME "qboot.rom" #define MICROVM_BIOS_FILENAME "bios-microvm.bin" ... if (mms->isa_serial) { serial_hds_isa_init(isa_bus, 0, 1); } if (!x86ms->igvm) { const char *default_firmware = x86_machine_is_acpi_enabled(x86ms) ? MICROVM_BIOS_FILENAME : MICROVM_QBOOT_FILENAME; x86_bios_rom_init(x86ms, default_firmware, get_system_memory(), true); } }
Source: hw/i386/microvm.c (https://github.com/qemu/qemu/blob/master/hw/i386/microvm.c)

# ‘microvm’ virtual platform (\`microvm\`) \`microvm\` is a machine type inspired by \`Firecracker\` and constructed after its machine model. It’s a minimalist machine type without \`PCI\` nor \`ACPI\` support, designed for short-lived guests. microvm also establishes a baseline for benchmarking and optimizing both QEMU and guest operating systems, since it is optimized for both boot time and footprint. ... The microvm machine type supports the following devices: - ISA bus - i8259 PIC (optional) - i8254
Source: ‘microvm’ virtual platform (microvm) — QEMU  documentation (https://www.qemu.org/docs/master/system/i386/microvm.html)

---

**Sources:**
1. File: microvm.c | Debian Sources
   https://sources.debian.org/src/qemu/1%3A5.2%2Bdfsg-11%2Bdeb11u3/hw/i386/microvm.c

2. qemu/pc-bios/meson.build at master · qemu/qemu · GitHub
   https://github.com/qemu/qemu/blob/master/pc-bios/meson.build

3. https://ubuntu.com/server/docs/explanation/virtualisation/qemu-microvm/
   https://ubuntu.com/server/docs/explanation/virtualisation/qemu-microvm/

4. https://sources.debian.org/src/qemu/1%3A5.2%2Bdfsg-11%2Bdeb11u3/debian/rules
   https://sources.debian.org/src/qemu/1%3A5.2%2Bdfsg-11%2Bdeb11u3/debian/rules

5. https://www.mail-archive.com/qemu-devel%40nongnu.org/msg719257.html
   https://www.mail-archive.com/qemu-devel%40nongnu.org/msg719257.html

6. https://qemu.googlesource.com/qemu/%2B/refs/tags/v10.2.0-rc2/pc-bios/meson.build
   https://qemu.googlesource.com/qemu/%2B/refs/tags/v10.2.0-rc2/pc-bios/meson.build

7. hw/i386/microvm.c
   https://github.com/qemu/qemu/blob/master/hw/i386/microvm.c

8. ‘microvm’ virtual platform (microvm) — QEMU  documentation
   https://www.qemu.org/docs/master/system/i386/microvm.html

## Query: "${QUERIES[1]}"

## OpenAI

\`bios-microvm.bin\` may simply be absent from newer Debian packages: it appears in the Bullseye \`qemu-system-data\` file list, but not the Trixie list. Debian’s QEMU packaging notes that \`bios-microvm.bin\` was renamed to \`qboot.rom\`. ([packages.debian.org](https://packages.debian.org/en/bullseye/all/qemu-system-data/filelist?utm_source=openai))

Try pointing QEMU at the replacement:

\`\`\`bash
-bios /usr/share/qemu/qboot.rom
\`\`\`

Check whether it’s installed with \`dpkg -L qemu-system-data | grep -E 'qboot|bios-microvm'\`. If neither file is present, install or reinstall the package: \`sudo apt install --reinstall qemu-system-data\`.

## Exa

QEMU provides additional components that were added to support this special use case: 1. The \`microvm\` machine type 2. Alternative simple firmware (FW) that can boot Linux called \`qboot\` 3. Ubuntu has a QEMU build with reduced features matching these use cases called \`qemu-system-x86-microvm\` ... ## Using \`qboot\` and \`microvm\`¶ In the same way as \`qemu-system-x86-microvm\` is a reduced QEMU, \`qboot\` is a simpler variant to the extended feature set of SeaBIOS or UEFI that can do less, but therefor
Source: QEMU microvm ¶ (https://ubuntu.com/server/docs/explanation/virtualisation/qemu-microvm/)

Whenever I attempt to start a KVM virtual machine on Ubuntu 14.04 with the kvm command, I get the following error: qemu: could not load PC BIOS 'bios-256k.bin' I have searched for this file and found it exists in the /usr/share/qemu directory as a symlink to ../seabios/bios-256k.bin. When I attempt to view the contents of that directory with ls, the system says that there is no such file or directory. However, I can cd to that directory and view the BIOS file. When I type ls .. from the qemu dir
Source: Cannot Start KVM VM Because Missing BIOS (https://unix.stackexchange.com/questions/134893/cannot-start-kvm-vm-because-missing-bios)

---

**Sources:**
1. Debian -- File list of package qemu-system-data/bullseye/all
   https://packages.debian.org/en/bullseye/all/qemu-system-data/filelist

2. https://sources.debian.org/src/seabios/1.17.0-1/debian/changelog
   https://sources.debian.org/src/seabios/1.17.0-1/debian/changelog

3. https://packages.debian.org/trixie/all/qemu-system-data/filelist
   https://packages.debian.org/trixie/all/qemu-system-data/filelist

4. Cannot Start KVM VM Because Missing BIOS
   https://unix.stackexchange.com/questions/134893/cannot-start-kvm-vm-because-missing-bios`;
const SEARCH_ID = "mwl9g72zck7gtq";
const searched = `${found}
---
Full search results are stored as responseId "${SEARCH_ID}". Use get_search_content({ responseId: "${SEARCH_ID}", queryIndex: 0, offset: 0, limit: 30000 }) to retrieve the first bounded page; repeat with queryIndex 1 through 1.`;

/** What the extension adds to a failed fetch, for the model: the settings that would give it another way. */
const FALLBACKS = `

Fallback options:
  • Set firecrawlBaseUrl in /Users/sam/.pi/web-search.json to a self-hosted Firecrawl instance
  • Set crawl4aiBaseUrl in /Users/sam/.pi/web-search.json to a self-hosted Crawl4AI instance
  • Set tinyfishApiKey in /Users/sam/.pi/web-search.json or TINYFISH_API_KEY
  • Set kagiApiKey in /Users/sam/.pi/web-search.json or KAGI_API_KEY
  • Set exaApiKey in /Users/sam/.pi/web-search.json or EXA_API_KEY and add "exa" to fetchRouting.providers
  • Set GEMINI_API_KEY in /Users/sam/.pi/web-search.json
  • Sign into gemini.google.com in Chrome
  • Use web_search to find content about this topic`;

const PAGES = [
	"https://packages.debian.org/trixie/all/seabios/filelist",
	"https://packages.debian.org/trixie/all/qemu-system-data/filelist",
	"https://sources.debian.org/src/seabios/1.17.0-1/debian/changelog",
];
const PAGES_ID = "mwl9gbpei2o2qt";
const pages = toolCall(callId("web-access pages"), "fetch_content", { urls: PAGES });

const FILE_LIST = "https://packages.debian.org/trixie/amd64/qemu-system-x86/filelist";
const FILE_LIST_ID = "mwl9hus1qj7nyh";
const fileList = toolCall(callId("web-access file list"), "fetch_content", { url: FILE_LIST });

const stored = toolCall(callId("web-access stored"), "get_search_content", { responseId: PAGES_ID, urlIndex: 0 });
const find = toolCall(callId("web-access find"), "get_search_content", {
	responseId: PAGES_ID,
	urlIndex: 1,
	findText: ["bios-256k", "bios.bin", "microvm"],
});

const FORUM = "https://unix.stackexchange.com/questions/134893/cannot-start-kvm-vm-because-missing-bios";
const forum = toolCall(callId("web-access forum"), "fetch_content", { url: FORUM });

const CLAIM = "Debian trixie ships bios-microvm.bin in the seabios package, not in qemu-system-data.";
const CHECKS = ["debian trixie seabios bios-microvm.bin", "qemu-system-data bios-microvm.bin moved to seabios"];
const CHECK_ID = "mwl9k41dq0r8ze";
const RATIONALE = "Passages mention the claim's terms but contain no clear support or contradiction markers.";
const check = toolCall(callId("web-access check"), "source_check", {
	claim: CLAIM,
	queries: CHECKS,
	fetchContent: true,
});
const SOURCES = [
	{
		url: PAGES[0]!,
		title: "Debian -- File list of package seabios/trixie/all",
		quality: "official_docs",
		passages: ["/usr/share/seabios/bios-256k.bin /usr/share/seabios/bios-microvm.bin /usr/share/seabios/bios.bin"],
	},
	{
		url: PAGES[1]!,
		title: "Debian -- File list of package qemu-system-data/trixie/all",
		quality: "official_docs",
		passages: [
			"/usr/share/qemu/multiboot.bin /usr/share/qemu/multiboot_dma.bin /usr/share/qemu/pvh.bin /usr/share/qemu/qboot.rom",
		],
	},
	{
		url: "https://www.qemu.org/docs/master/system/i386/microvm.html",
		title: "‘microvm’ virtual platform (microvm) — QEMU  documentation",
		quality: "official_docs",
		passages: [
			"`microvm` is a machine type inspired by `Firecracker` and constructed after its machine model. It’s a minimalist machine type without `PCI` nor `ACPI` support, designed for short-lived guests.",
			"By default, microvm uses `qboot` as its BIOS, to obtain better boot times, but it’s also compatible with `SeaBIOS`.",
		],
	},
	{ url: FORUM, title: FORUM, quality: "unknown", passages: [] },
];
const checkedAt = ago(26);
const artifact = {
	id: CHECK_ID,
	type: "research",
	timestamp: checkedAt,
	query: CLAIM,
	sources: SOURCES.map(({ url, title, quality, passages }, index) => ({
		rank: index + 1,
		url,
		title,
		snippet: "",
		quality,
		fetched: passages.length > 0,
		fetch_timestamp: checkedAt,
		...(passages.length > 0 ? {} : { fetch_error: `HTTP 403: Forbidden${FALLBACKS}` }),
	})),
	passages: SOURCES.flatMap(({ url, passages }, index) =>
		passages.map((passage, at) => ({
			passage_id: `p-${index + 1}-${at}`,
			source_url: url,
			source_rank: index + 1,
			text: passage,
		})),
	),
	provider: "all",
	filters: { domain_include: [], domain_exclude: [] },
	claims: [
		{
			claim: CLAIM,
			status: "unclear",
			supporting_passages: [],
			contradicting_passages: [],
			rationale: RATIONALE,
			confidence: 0.3,
		},
	],
};
const checked = `# Source check: ${CLAIM}

**Status:** unclear (confidence 0.30)
**Rationale:** ${RATIONALE}

## Sources
${artifact.sources
	.map(({ rank, quality, title, url }) =>
		[
			`${rank}. [${quality}] ${title}\n   ${url}`,
			...artifact.passages
				.filter((passage) => passage.source_rank === rank)
				.map((passage) => `   - ${passage.passage_id}: ${passage.text}`),
		].join("\n"),
	)
	.join("\n")}

Artifact responseId: ${CHECK_ID} (retrievable via get_search_content).`;

const before = snapshot(
	"web-access",
	entries(
		system(t(0)),
		user(
			t(0),
			"qemu-system-x86_64 -M microvm fails on Debian trixie: “could not load PC BIOS 'bios-microvm.bin'”. Which package ships that file now?",
		),
		assistant(t(1), [
			thinking(
				"The file used to come with qemu-system-data. I can't tell from memory where trixie put it, so I'll look it up: first turn on web access, then search and read Debian's package file lists.",
			),
			enable,
		]),
		toolResult(t(3), enable, `Enabled: ${TOOLS.join(", ")}.`, { details: { enabled: TOOLS }, durationMs: 1 }),
		assistant(t(1), [search]),
		toolResult(t(11), search, searched, {
			details: {
				queries: QUERIES,
				queryCount: 2,
				successfulQueries: 2,
				totalResults: 12,
				includeContent: false,
				fetchId: null,
				searchId: SEARCH_ID,
				queryProviders: QUERIES.map((query) => ({ query, providers: ["openai", "exa"] })),
				truncated: false,
				originalChars: found.length,
				returnedChars: found.length,
				omittedChars: 0,
			},
			durationMs: 8699,
		}),
		assistant(t(1), [pages, fileList]),
		toolResult(
			t(5),
			pages,
			`## Fetched URLs

- Debian -- File list of package seabios/trixie/all (647 chars)
- Debian -- File list of package qemu-system-data/trixie/all (14652 chars)
- ${PAGES[2]}: Error - Page appears to be JavaScript-rendered (content loads dynamically)${FALLBACKS}

---
Use get_search_content({ responseId: "${PAGES_ID}", urlIndex: 0 }) to retrieve bounded content slices.`,
			{
				details: { urls: PAGES, urlCount: 3, successful: 2, totalChars: 15299, responseId: PAGES_ID },
				durationMs: 1527,
			},
		),
		toolResult(
			t(0),
			fileList,
			[
				text(
					"## File list of package qemu-system-x86 in trixie of architecture amd64\n\n```\n/usr/bin/kvm\n/usr/bin/qemu-system-amd64\n/usr/bin/qemu-system-i386\n/usr/bin/qemu-system-x86_64\n/usr/bin/qemu-system-x86_64-microvm\n/usr/share/doc/qemu-system-x86\n/usr/share/man/man1/kvm.1.gz\n/usr/share/man/man1/qemu-system-amd64.1.gz\n/usr/share/man/man1/qemu-system-i386.1.gz\n/usr/share/man/man1/qemu-system-x86_64-microvm.1.gz\n/usr/share/man/man1/qemu-system-x86_64.1.gz\n```\n\n---\n\nThis page is also available in the following languages (How to set [the default document language](https://www.debian.org/intro/cn)):\n\n---\n\nSee our [contact page](https://www.debian.org/contact) to get in touch.\n\nContent Copyright © 1997 - 2026 [SPI Inc.](https://www.spi-inc.org/); See [license terms](https://www.debian.org/license). Debian is a [trademark](https://www.debian.org/trademark) of SPI Inc. [Learn more about this site](https://packages.debian.org/about/).",
				),
				text(
					`\n---\nFull content is stored as responseId "${FILE_LIST_ID}". Use get_search_content({ responseId: "${FILE_LIST_ID}", urlIndex: 0, offset: 0 }) to retrieve it.`,
				),
			],
			{
				details: {
					urls: [FILE_LIST],
					urlCount: 1,
					successful: 1,
					totalChars: 929,
					title: "Debian -- File list of package qemu-system-x86/trixie/amd64",
					responseId: FILE_LIST_ID,
					truncated: false,
					hasImage: false,
					imageCount: 0,
					mode: "readable",
					totalBytes: 930,
					totalLines: 25,
					shownBytes: 930,
					shownLines: 25,
				},
				durationMs: 489,
			},
		),
		assistant(t(1), [stored, find, forum]),
		toolResult(
			t(1),
			stored,
			"# Debian -- File list of package seabios/trixie/all\n\n## File list of package _seabios_ in _trixie_ of architecture _all_\n\n/usr/share/doc/seabios/changelog.Debian.gz\n/usr/share/doc/seabios/copyright\n/usr/share/seabios/acpi-dsdt.aml\n/usr/share/seabios/bios-256k.bin\n/usr/share/seabios/bios-microvm.bin\n/usr/share/seabios/bios.bin\n/usr/share/seabios/vgabios-ati.bin\n/usr/share/seabios/vgabios-bochs-display.bin\n/usr/share/seabios/vgabios-cirrus.bin\n/usr/share/seabios/vgabios-isavga.bin\n/usr/share/seabios/vgabios-qxl.bin\n/usr/share/seabios/vgabios-ramfb.bin\n/usr/share/seabios/vgabios-stdvga.bin\n/usr/share/seabios/vgabios-virtio.bin\n/usr/share/seabios/vgabios-vmware.bin\n/usr/share/seabios/vgabios.bin",
			{
				details: {
					url: PAGES[0],
					title: "Debian -- File list of package seabios/trixie/all",
					contentLength: 647,
					offset: 0,
					limit: 30000,
					returnedChars: 647,
					nextOffset: null,
					truncated: false,
				},
				durationMs: 0,
			},
		),
		toolResult(
			t(0),
			find,
			'# Debian -- File list of package qemu-system-data/trixie/all\n\nText matches (case-insensitive)\n\n1. "microvm" ×1\n…/doc/qemu-system-common/system/generic-loader.html /usr/share/doc/qemu-system-common/system/guest-loader.html /usr/share/doc/qemu-system-common/system/i386/amd-memory-encryption.html /usr/share/doc/qemu-system-common/system/i386/cpu.html /usr/share/doc/qemu-system-common/system/i386/hyperv.html /usr/share/doc/qemu-system-common/system/i386/kvm-pv.html /usr/share/doc/qemu-system-common/system/i386/microvm.html /usr/share/doc/qemu-system-common/system/i386/nitro-enclave.html /usr/share/doc/qemu-system-common/system/i386/pc.html /usr/share/doc/qemu-system-common/system/i386/sgx.html /usr/share/doc/qemu-system-common/system/i386/xen.html /usr/share/doc/qemu-system-common/system/i386/xenpvh.html /usr/share/doc/qemu-system-common/system/images.html /usr/share/doc/qemu-system-common/system/index.html /u…\n\nNo matches: "bios-256k", "bios.bin"',
			{
				details: {
					url: PAGES[1],
					title: "Debian -- File list of package qemu-system-data/trixie/all",
					contentLength: 14652,
					findMode: "case-insensitive",
					matchCount: 1,
					returnedMatches: 1,
					queryResults: [
						{ query: "bios-256k", matchCount: 0 },
						{ query: "bios.bin", matchCount: 0 },
						{ query: "microvm", matchCount: 1 },
					],
				},
				durationMs: 1,
			},
		),
		toolResult(t(2), forum, `Error: HTTP 403: Forbidden${FALLBACKS}`, {
			details: {
				urls: [FORUM],
				urlCount: 1,
				successful: 0,
				error: `HTTP 403: Forbidden${FALLBACKS}`,
				responseId: "mwl9j0x2n5c7ta",
			},
			isError: true,
			durationMs: 1124,
		}),
		assistant(t(1), [check]),
		toolResult(t(97), check, checked, {
			details: {
				responseId: CHECK_ID,
				artifact,
				sourceCount: artifact.sources.length,
				passageCount: artifact.passages.length,
				searchCount: CHECKS.length,
			},
			durationMs: 97_415,
		}),
	),
	{ activity: activity({ running: true }) },
);

const BACKPORTS = ["debian trixie-backports seabios bios-microvm.bin", "qemu trixie-backports qemu-system-data qboot"];
const again = toolCall(callId("web-access again"), "web_search", { queries: BACKPORTS, numResults: 5 });
const next = assistant(ago(22), [
	text(
		"In trixie, `bios-microvm.bin` is in the `seabios` package (`/usr/share/seabios/bios-microvm.bin`); `qemu-system-data` only has `qboot.rom`. I'll check whether trixie-backports changes that.",
	),
	again,
]);

/** pi-web-access's tools in a run, with a search running. */
export const webAccess: ConversationFixture = {
	id: "web-access",
	title: "Web access at work",
	snapshot: before,
	events: events(
		before,
		{ type: "turn_start" },
		...written(next),
		appended(chain(before.entries, next)[0]!),
		{ type: "tool_execution_start", toolCallId: again.id, toolName: again.name, args: again.arguments },
		{
			type: "tool_execution_update",
			toolCallId: again.id,
			toolName: again.name,
			args: again.arguments,
			partialResult: {
				content: [{ type: "text", text: `Searching "${BACKPORTS[0]}" (0/2 complete)...` }],
				details: { phase: "searching", progress: 0, currentQuery: BACKPORTS[0] },
			},
		},
	),
};
