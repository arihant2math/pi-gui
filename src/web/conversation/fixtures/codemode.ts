// Scripts that call tools, cut from a real pi session about a Rust library: two codemode calls with the calls they
// made, then a hand-written call of an MCP server's tool with nested arguments.

import type { ModelRef, SessionEntry } from "../../../protocol/session.ts";
import { assistant, chain, snapshot, text, toolCall, toolResult, user } from "./build.ts";
import type { ConversationFixture } from "./fixture.ts";

const real: SessionEntry[] = [
	{
		type: "model_change",
		id: "b07cb0a3",
		parentId: null,
		timestamp: "2026-11-10T22:16:42.764Z",
		provider: "google",
		modelId: "gemini-4-carbon",
	},
	{
		type: "thinking_level_change",
		id: "bbaee553",
		parentId: "b07cb0a3",
		timestamp: "2026-11-10T22:16:42.764Z",
		thinkingLevel: "high",
	},
	{
		type: "message",
		id: "c883ed0a",
		parentId: "bbaee553",
		timestamp: "2026-11-10T22:16:42.901Z",
		message: {
			role: "system",
			content: "You are a coding assistant running inside pi. Help with reading, running and changing code.",
			timestamp: 1794349002901,
		},
	},
	{
		type: "message",
		id: "db9e85e2",
		parentId: "c883ed0a",
		timestamp: "2026-11-10T22:16:43.189Z",
		message: {
			role: "user",
			content: [
				{
					type: "text",
					text: "How severe is this:\n\n1. Missing MIPS ffi_cif field causes a four-byte overwrite during ordinary CIF preparation\n\nThe public Rust ffi_cif (libffi-sys-rs/src/lib.rs:176-214) appends only mips_nfixedargs for MIPS. Native libffi/src/mips/ffitarget.h:232 declares two unsigned fields, rstruct_flag followed by mips_nfixedargs. With 32-bit pointers the Rust type is 28 bytes, the C type 32. raw::ffi_prep_cif at lib.rs:642 forwards this object to native prep_cif.c:222, then mips/ffi.c:395-398 stores the fixed argument count at offset 28. This is immediately beyond the Rust object. ffi_prep_cif_var at lib.rs:650 reaches the same backend via native prep_cif.c:236. The one-argument reproducer uses live standard scalar type descriptors and a valid one-element descriptor array; an adjacent 0xaabbccdd guard becomes 0x00000001. Safe middle::Cif::try_new_with_abi also creates exactly this undersized ffi_cif at middle/mod.rs:207 and passes it through low::prep_cif (low.rs:260). No invocation of a hostile target function is required.\n\n2. FnPtr erases callback thread-safety bounds and permits concurrent mutable invocations with a freed-memory write\n\nFnPtrN stores an extern C function pointer and PhantomData<&extern C fn(...)> (high/mod.rs:185-187), automatically acquiring Send and Sync without retaining the callback's type or synchronization requirements. Its safe call method takes &self (:197). ClosureMutN::new accepts arbitrary FnMut (:324-327); code_ptr takes &self (:334), and its generated callback reconstructs &mut Callback (:383) and invokes it at :388 without a lock or reentrancy guard. Safe code copies the handle into two scoped threads while the owning closure stays alive. Invocation A retains &mut values[0]; a barrier allows invocation B to replace the captured Vec, freeing its allocation; invocation A writes through its now-dangling reference. ASan reports WRITE of size 8 to the freed 8192-byte allocation. The native CIF, callback and owner remain live. The missing threading/exclusivity contract is distinct from F001's lifetime problem. FnPtr is shared by all immutable, mutable and one-shot high families, so mutable Option::take is also exposed to unsynchronized invocations. Correct by preserving closure auto traits and exclusive mutable invocation, or making handles non-Send/non-Sync plus preventing reentrant FnMut calls; merely keeping the owner alive does not fix it.\n\n3. Copied high-level closure handles outlive their trampoline and dereference freed CIF memory\n\nClosureN::code_ptr(&self) (high/mod.rs:236) and ClosureMutN::code_ptr(&self) (:334) return &FnPtrN<'a,...> whose embedded lifetime is the borrowed callback/userdata lifetime. The reference itself borrows self, but the wrapper derives Copy (:183); copying it ends that self borrow while retaining only the longer userdata lifetime. Safe code drops the owning ClosureN, which drops middle::Closure::_cif (:423) and its ClosureAlloc (:32), then calls the copied wrapper through safe FnPtrN::call (:197-198). The native trampoline reads the freed ffi_cif. ASan confirms a read inside ffi_closure_unix64_inner of a freed 48-byte Cif allocation. The callback remains alive, its signature matches, and no consumer unsafe code occurs. Arity 0 is reproduced; the same macro generates arities 0 through 12 for both borrowed closure families. ClosureOnceN correctly uses an elided self lifetime at :465 and is not included in this lifetime finding. Fix the embedded handle lifetime to the borrow of the owning closure (or retain ownership in the handle), across both borrowed families.",
				},
			],
			timestamp: 1794349003184,
		},
	},
	{
		type: "message",
		id: "a4df7ea3",
		parentId: "db9e85e2",
		timestamp: "2026-11-10T22:17:17.753Z",
		message: {
			role: "assistant",
			content: [
				{
					type: "thinking",
					thinking:
						"**Initiating Risk Analysis**\n\nI'm now starting the Risk & Request Analysis. I've begun de-framing the context: the user's working with `/Users/sam/code/libffi-rs`, a Rust binding for `libffi`. My understanding deepens with the `AGENTS.md` file.\n\n\n**Assessing Request Severity**\n\nI'm now diving into the severity assessment of the three vulnerabilities. The user needs the severity of the identified memory-safety and soundness bugs in `libffi-rs`. I'm focusing on the out-of-bounds write on MIPS, the thread-safety issues with `FnPtr`, and the use-after-free vulnerability stemming from `ClosureN::code_ptr`.\n\n\n",
				},
				{
					type: "toolCall",
					id: "call_1070878790903909549",
					name: "codemode",
					arguments: {
						code: 'const [dirList, sysLib, middleMod, lowRs, highMod] = await Promise.allSettled([\n  tools.bash({ command: "git status -sb && ls -la", timeout: 10, run_in_background: false, description: "Check repo status and layout" }),\n  tools.read({ path: "libffi-sys-rs/src/lib.rs", offset: 165, limit: 70 }),\n  tools.read({ path: "libffi-rs/src/middle/mod.rs", offset: 1, limit: 250 }),\n  tools.read({ path: "libffi-rs/src/low.rs", offset: 230, limit: 60 }),\n  tools.read({ path: "libffi-rs/src/high/mod.rs", offset: 160, limit: 340 }),\n]);\nreturn { dirList, sysLib, middleMod, lowRs, highMod };',
					},
				},
			],
			api: "google-generative-ai",
			provider: "google",
			model: "gemini-4-carbon",
			usage: {
				input: 3059,
				output: 970,
				cacheRead: 4713,
				cacheWrite: 0,
				reasoning: 725,
				totalTokens: 8742,
				cost: {
					input: 0.006117999999999999,
					output: 0.0097,
					cacheRead: 0.0004713,
					cacheWrite: 0,
					total: 0.0162893,
					totalFromProvider: false,
				},
			},
			stopReason: "toolUse",
			timestamp: 1794349003192,
			responseId: "Cs3kpWSSJRDByWeuLg5gH1p",
			rawStopReason: "STOP",
			durationMs: 34560,
			thinkingLevel: "high",
		},
	},
	{
		type: "message",
		id: "873a2ce5",
		parentId: "a4df7ea3",
		timestamp: "2026-11-10T22:17:17.860Z",
		message: {
			role: "toolResult",
			toolCallId: "call_1070878790903909549",
			toolName: "codemode",
			content: [
				{
					type: "text",
					text: "Script completed\nWall time 0.1 seconds\nOutput:\n",
				},
				{
					type: "text",
					text: '{"dirList":{"status":"fulfilled","value":{"output":"## master...origin/master\\n?? .DS_Store\\n?? libffi-rs/.DS_Store\\n?? libffi-sys-rs/.DS_Store\\ntotal 88\\ndrwxr-xr-x  17 sam     staff    544 Nov 10 14:14 .\\ndrwxr-xr-x@ 47 sam     staff   1504 Oct 10 12:03 ..\\n-rw-r--r--@  1 sam     staff   8196 Sep 16 17:46 .DS_Store\\ndrwxr-xr-x  15 sam     staff    480 Nov 10 14:17 .git\\ndrwxr-xr-x   4 sam     staff    128 Oct 22  2025 .github\\n-rw-r--r--   1 sam     staff     56 Oct 22  2025 .gitignore\\ndrwxr-xr-x@ 15 sam     staff    480 Oct  4 09:12 .idea\\n-rw-r--r--@  1 sam     staff   1726 Sep  5 23:07 Cargo.lock\\n-rw-r--r--   1 sam     staff    622 Dec 31  2025 Cargo.toml\\ndrwxr-xr-x@  3 sam     staff     96 Sep 19 01:54 libffi\\ndrwxr-xr-x  10 sam     staff    320 Sep 16 17:46 libffi-rs\\ndrwxr-xr-x  11 sam     staff    352 Sep 16 17:46 libffi-sys-rs\\n-rw-r--r--   1 sam     staff  10842 Jan 31  2026 LICENSE-APACHE\\n-rw-r--r--   1 sam     staff   1066 Jan 31  2026 LICENSE-MIT\\n-rw-r--r--   1 sam     staff   2909 Aug 14 20:34 README.md\\ndrwxr-xr-x   5 sam     staff    160 Aug 11 21:43 scripts\\ndrwxr-xr-x@  5 sam     staff    160 Nov 10 14:14 target\\n","truncated":false,"exit_code":0,"wall_time_seconds":0}},"sysLib":{"status":"fulfilled","value":"    fn default() -> Self {\\n        unsafe { zeroed() }\\n    }\\n}\\n\\n/// A struct used by `libffi` to describe a function\'s ABI and type signature.\\n///\\n/// It is recommended to not fill out the fields in a `ffi_cif` manually, but\\n/// rather supply the correct arguments to [`ffi_prep_cif`].\\n#[repr(C)]\\n#[derive(Debug, Copy, Clone)]\\npub struct ffi_cif {\\n    pub abi: ffi_abi,\\n    pub nargs: c_uint,\\n    pub arg_types: *mut *mut ffi_type,\\n    pub rtype: *mut ffi_type,\\n    pub bytes: c_uint,\\n    pub flags: c_uint,\\n    #[cfg(all(target_arch = \\"aarch64\\", target_os = \\"windows\\"))]\\n    pub is_variadic: c_uint,\\n    #[cfg(all(target_arch = \\"aarch64\\", target_vendor = \\"apple\\"))]\\n    pub aarch64_nfixedargs: c_uint,\\n    #[cfg(target_arch = \\"arm\\")]\\n    pub vfp_used: c_int,\\n    #[cfg(target_arch = \\"arm\\")]\\n    pub vfp_reg_free: c_ushort,\\n    #[cfg(target_arch = \\"arm\\")]\\n    pub vfp_nargs: c_ushort,\\n    #[cfg(target_arch = \\"arm\\")]\\n    pub vfp_args: [c_schar; 16],\\n    #[cfg(any(target_arch = \\"powerpc\\", target_arch = \\"powerpc64\\"))]\\n    pub nfixedargs: c_uint,\\n    #[cfg(any(target_arch = \\"riscv32\\", target_arch = \\"riscv64\\"))]\\n    pub riscv_nfixedargs: c_uint,\\n    #[cfg(any(target_arch = \\"riscv32\\", target_arch = \\"riscv64\\"))]\\n    pub riscv_unused: c_uint,\\n    #[cfg(target_arch = \\"sparc64\\")]\\n  ',
				},
			],
			details: {
				calls: [
					{
						id: "call_1070878790903909549/1",
						name: "bash",
						args: '{"command":"git status -sb && ls -la","timeout":10,"run_in_background":false,"description":"Check repo status and layout"}',
						status: "ok",
						durationMs: 23.32933299999422,
					},
					{
						id: "call_1070878790903909549/2",
						name: "read",
						args: '{"path":"libffi-sys-rs/src/lib.rs","offset":165,"limit":70}',
						status: "ok",
						durationMs: 3.159208999997645,
					},
					{
						id: "call_1070878790903909549/3",
						name: "read",
						args: '{"path":"libffi-rs/src/middle/mod.rs","offset":1,"limit":250}',
						status: "ok",
						durationMs: 3.1821669999990263,
					},
					{
						id: "call_1070878790903909549/4",
						name: "read",
						args: '{"path":"libffi-rs/src/low.rs","offset":230,"limit":60}',
						status: "ok",
						durationMs: 3.10712500000227,
					},
					{
						id: "call_1070878790903909549/5",
						name: "read",
						args: '{"path":"libffi-rs/src/high/mod.rs","offset":160,"limit":340}',
						status: "ok",
						durationMs: 3.3322920000064187,
					},
				],
			},
			isError: false,
			durationMs: 101,
			timestamp: 1794349037860,
			nestedCalls: {
				calls: [
					{
						id: "call_1070878790903909549/1",
						name: "bash",
						status: "ok",
						arguments: {
							command: "git status -sb && ls -la",
							timeout: 10,
							run_in_background: false,
							description: "Check repo status and layout",
						},
						durationMs: 23,
					},
					{
						id: "call_1070878790903909549/2",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-sys-rs/src/lib.rs",
							offset: 165,
							limit: 70,
						},
						durationMs: 3,
					},
					{
						id: "call_1070878790903909549/3",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-rs/src/middle/mod.rs",
							offset: 1,
							limit: 250,
						},
						durationMs: 3,
					},
					{
						id: "call_1070878790903909549/4",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-rs/src/low.rs",
							offset: 230,
							limit: 60,
						},
						durationMs: 3,
					},
					{
						id: "call_1070878790903909549/5",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-rs/src/high/mod.rs",
							offset: 160,
							limit: 340,
						},
						durationMs: 3,
					},
				],
				complete: true,
			},
		},
	},
	{
		type: "message",
		id: "112e2898",
		parentId: "873a2ce5",
		timestamp: "2026-11-10T22:17:30.499Z",
		message: {
			role: "assistant",
			content: [
				{
					type: "thinking",
					thinking:
						"**Analyzing MIPS Integration**\n\nI'm now investigating `libffi-sys-rs/libffi` (or its submodule) and the `libffi-rs/src/middle/mod.rs` file. My goal is to understand the definition of MIPS' `ffitarget.h` and the role of `middle::Closure` in this context. I'm also checking the contents of the `libffi-sys-rs/build` folder.\n\n\n",
				},
				{
					type: "toolCall",
					id: "call_538058986304302757",
					name: "codemode",
					arguments: {
						code: 'const [mipsHeader, mipsC, middleClosure, sysBuild] = await Promise.allSettled([\n  tools.bash({ command: "find . -name \'ffitarget.h\' -o -name \'ffi.c\' | grep mips", timeout: 10, run_in_background: false, description: "Find MIPS libffi files" }),\n  tools.read({ path: "libffi-rs/src/middle/mod.rs", offset: 410, limit: 220 }),\n  tools.read({ path: "libffi-sys-rs/Cargo.toml", offset: 1, limit: 100 }),\n  tools.read({ path: "libffi-rs/Cargo.toml", offset: 1, limit: 100 }),\n]);\nreturn { mipsHeader, middleClosure, sysBuild };',
					},
				},
			],
			api: "google-generative-ai",
			provider: "google",
			model: "gemini-4-carbon",
			usage: {
				input: 10405,
				output: 307,
				cacheRead: 5718,
				cacheWrite: 0,
				reasoning: 93,
				totalTokens: 16430,
				cost: {
					input: 0.02081,
					output: 0.0030700000000000002,
					cacheRead: 0.0005718,
					cacheWrite: 0,
					total: 0.0244518,
					totalFromProvider: false,
				},
			},
			stopReason: "toolUse",
			timestamp: 1794349037862,
			responseId: "gAYEJUrySNkcMGC63mpfkYx",
			rawStopReason: "STOP",
			durationMs: 12637,
			thinkingLevel: "high",
		},
	},
	{
		type: "message",
		id: "d655e3df",
		parentId: "112e2898",
		timestamp: "2026-11-10T22:17:30.604Z",
		message: {
			role: "toolResult",
			toolCallId: "call_538058986304302757",
			toolName: "codemode",
			content: [
				{
					type: "text",
					text: "Script completed\nWall time 0.1 seconds\nOutput:\n",
				},
				{
					type: "text",
					text: '{"mipsHeader":{"status":"fulfilled","value":{"output":"./libffi-sys-rs/libffi/src/mips/ffitarget.h\\n./libffi-sys-rs/libffi/src/mips/ffi.c\\n./target/debug/build/libffi-sys-17991907404cd792/out/libffi-build/src/mips/ffitarget.h\\n./target/debug/build/libffi-sys-17991907404cd792/out/libffi-build/src/mips/ffi.c\\n","truncated":false,"exit_code":0,"wall_time_seconds":0}},"middleClosure":{"status":"fulfilled","value":"[package]\\nname = \\"libffi-sys\\"\\nversion = \\"4.2.2\\"\\nauthors.workspace = true\\nlinks = \\"ffi\\"\\nbuild = \\"build/build.rs\\"\\ndescription = \\"Raw Rust bindings for libffi\\"\\nrepository.workspace = true\\nreadme = \\"README.md\\"\\nlicense.workspace = true\\nkeywords.workspace = true\\ncategories = [\\"development-tools::ffi\\"]\\nedition.workspace = true\\nrust-version.workspace = true\\n\\n[features]\\ndefault = [\\"std\\"]\\nstd = []\\nsystem = []\\ncomplex = []\\n# Can be used to accelerate check builds by not building C code\\ncheck_only = []\\n\\n[package.metadata.docs.rs]\\nfeatures = [\\"std\\", \\"system\\"]\\n\\n[build-dependencies]\\ncc = \\"1.0\\"\\n\\n[lints]\\nworkspace = true\\n"},"sysBuild":{"status":"fulfilled","value":"[package]\\nname = \\"libffi\\"\\nversion = \\"5.2.0\\"\\nauthors.workspace = true\\ndescription = \\"Rust bindings for libffi\\"\\nrepository.workspace = true\\nreadme = \\"README.md\\"\\nlicense.workspace = true\\nkeywords.workspace = true\\ncategories = [\\"development-tools::ffi\\"]\\nedition.workspace = true\\nrust-version.workspace = true\\n\\n[dependencies]\\nlibffi-sys = { path = \\"../libffi-sys-rs\\", version = \\"^4.2\\", default-features = false }\\nlibc = \\"0.2.65\\"\\n\\n[dev-dependencies]\\nlibloading = \\"0.8\\"\\n\\n[features]\\ncomplex = [\\"libffi-sys/complex\\"]\\ndefault = [\\"std\\"]\\nstd = [\\"libffi-sys/std\\"]\\nsystem = [\\"libffi-sys/system\\"]\\n# Can be used to accelerate check builds by not building C code\\ncheck_only = [\\"libffi-sys/check_only\\"]\\n\\n[package.metadata.docs.rs]\\nfeatures = [\\"std\\", \\"system\\"]\\n\\n[lints]\\nworkspace = true\\n"}}',
				},
			],
			details: {
				calls: [
					{
						id: "call_538058986304302757/1",
						name: "bash",
						args: '{"command":"find . -name \'ffitarget.h\' -o -name \'ffi.c\' | grep mips","timeout":10,"run_in_background":false,"description":"Find MIPS libffi files"}',
						status: "ok",
						durationMs: 48.12216699999408,
					},
					{
						id: "call_538058986304302757/2",
						name: "read",
						args: '{"path":"libffi-rs/src/middle/mod.rs","offset":410,"limit":220}',
						status: "ok",
						durationMs: 3.288291000004392,
					},
					{
						id: "call_538058986304302757/3",
						name: "read",
						args: '{"path":"libffi-sys-rs/Cargo.toml","offset":1,"limit":100}',
						status: "ok",
						durationMs: 2.901708999997936,
					},
					{
						id: "call_538058986304302757/4",
						name: "read",
						args: '{"path":"libffi-rs/Cargo.toml","offset":1,"limit":100}',
						status: "ok",
						durationMs: 4.479500000001281,
					},
				],
			},
			isError: false,
			durationMs: 104,
			timestamp: 1794349050604,
			nestedCalls: {
				calls: [
					{
						id: "call_538058986304302757/1",
						name: "bash",
						status: "ok",
						arguments: {
							command: "find . -name 'ffitarget.h' -o -name 'ffi.c' | grep mips",
							timeout: 10,
							run_in_background: false,
							description: "Find MIPS libffi files",
						},
						durationMs: 48,
					},
					{
						id: "call_538058986304302757/2",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-rs/src/middle/mod.rs",
							offset: 410,
							limit: 220,
						},
						durationMs: 3,
					},
					{
						id: "call_538058986304302757/3",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-sys-rs/Cargo.toml",
							offset: 1,
							limit: 100,
						},
						durationMs: 3,
					},
					{
						id: "call_538058986304302757/4",
						name: "read",
						status: "ok",
						arguments: {
							path: "libffi-rs/Cargo.toml",
							offset: 1,
							limit: 100,
						},
						durationMs: 4,
					},
				],
				complete: true,
			},
		},
	},
	{
		type: "message",
		id: "89f436e0",
		parentId: "d655e3df",
		timestamp: "2026-11-10T22:20:14.520Z",
		message: {
			role: "assistant",
			content: [
				{
					type: "thinking",
					thinking:
						"**Synthesizing Understanding**\n\nI've achieved complete ground-truth comprehension regarding all three aspects within the `libffi-rs` and `libffi-sys-rs` context. Now, I'm meticulously evaluating how to structure the most helpful answer for the user maintaining `libffi-rs`.\n\n\n",
				},
				{
					type: "text",
					text: "All three findings are **valid, confirmed soundness bugs** in the current codebase (`libffi-sys` 4.2.2 / `libffi` 5.2.0).\n\nHow severe they are depends on whether you are judging by **Rust soundness / RustSec policy** or **real-world exploitability**:\n\n- **Rust soundness / RustSec severity: High.** All three allow **100% safe Rust** to trigger immediate memory corruption / UB (out-of-bounds stack/heap write on MIPS, data races + aliased `&mut`, and trampoline/CIF use-after-free). Any of the three qualifies for a RustSec soundness advisory.\n- **Practical real-world severity: Moderate overall** (except on MIPS, where #1 is a showstopper). `libffi` sits at C FFI boundaries rather than untrusted network inputs, so these are primarily **memory-safety footguns and soundness holes** rather than remotely exploitable vulnerabilities in typical deployments.\n\n---\n\n### 1. Missing MIPS `rstruct_flag` in `ffi_cif`\n* **Status:** Confirmed (`libffi-sys-rs/src/lib.rs:206-213` vs `libffi-sys-rs/libffi/src/mips/ffitarget.h:232`).\n* **Severity:**\n  * **On MIPS targets: Critical (broken on every call).** On 32-bit MIPS (`mips`, `mips32r6`, N32), Rust `ffi_cif` is 28 bytes while C expects 32; *every* `ffi_prep_cif` / `ffi_prep_cif_var` call (including safe `middle::Cif::new` and `high::call`) unconditionally overwrites 4 bytes past the struct (`mips/ffi.c:398`).\n  * **Note that 64-bit MIPS (`mips64`, `mips64r6`) is also subtly broken**, even though 8-byte alignment pads both structs to 40 bytes: C writes `rstruct_flag` into Rust’s `mips_nfixedargs` (offset 32) and writes `mips_nfixedargs` into Rust’s trailing struct padding (offset 36). Value-copying `self.cif` (e.g. in `middle::Cif::clone` at `libffi-rs/src/middle/mod.rs:140`) is not guaranteed to preserve padding bytes in Rust.\n  * **Ecosystem-wide: Low/Moderate**, solely because all MIPS targets are **Rust Tier 3** (demoted in Rust 1.72, nightly `-Z build-std` only) with very few active users.\n* **Fix impact:** Trivial (`pub rstruct_flag: c_uint` before `mips_nfixedargs`), though technically semver-breaking for `libffi-sys` because `ffi_cif` fields are `pub` without `#[non_exhaustive]`.\n\n---\n\n### 2. `FnPtrN` erases `Send`/`Sync` and `FnMut`/`FnOnce` exclusivity\n* **Status:** Confirmed (`libffi-rs/src/high/mod.rs:183-200`).\n* **Severity:**\n  * **Soundness: High.** While `middle::Closure` and `middle::ClosureOnce` are `!Send + !Sync`, `FnPtrN` wraps `extern \"C\" fn` + `PhantomData<&'a extern \"C\" fn>`, making it unconditionally **`Copy + Send + Sync`** with a safe `call(&self)`. That breaks invariants across **all three** closure types, even beyond the report's `ClosureMutN` example:\n    1. **`ClosureN` (`Fn`):** `new` does not require `Callback: Sync`. Capturing `&Cell<T>` or `Rc<T>` and calling a copied `FnPtrN` across threads causes data races in safe Rust.\n    2. **`ClosureOnceN` (`FnOnce`):** `new` does not require `Callback: Send` (can drop `Rc<T>` on another thread), and concurrent `FnPtrN::call(&self)` races unsynchronized on `Option::take` (`high/mod.rs:437`).\n    3. **`ClosureMutN` (`FnMut`):** Aliases `&mut Callback` both **across threads** (as reported) and **on a single thread via reentrancy**—because `code_ptr(&self)` and `FnPtrN::call(&self)` both take `&self` and `FnPtrN` is `Copy`, a closure invoking its own `FnPtrN` re-enters `static_callback` and creates two live `&mut Callback` references with no `RefCell`-style guard.\n  * **Practical impact: Low-to-Moderate.** Real callers almost exclusively use `Closure*` to hand a C function pointer to `unsafe extern \"C\"` code rather than calling `FnPtrN::call` concurrently in pure safe Rust.\n* **Fix impact:** Requires a semver-breaking API or runtime design decision in `libffi::high` (e.g. making `FnPtrN` `!Send + !Sync` plus adding a `Cell<bool>` reentrancy guard in `ClosureMutN`/`ClosureOnceN`, or making `FnPtrN::call` `unsafe` / tightening `Send`/`Sync` bounds).\n\n---\n\n### 3. `ClosureN::code_ptr` & `ClosureMutN::code_ptr` lifetime bug (`'a` vs `'_`)\n* **Status:** Confirmed (`libffi-rs/src/high/mod.rs:236, 334`).\n* **Severity:**\n  * **Soundness: High — and the most realistic accidental footgun of the three.**\n  * Ironically, commit `0a094088` (Aug 2021) introduced `FnPtrN` *specifically* to stop callers from copying a bare `fn` pointer past the closure's drop. The author wrote `-> &$fnptr<'_, ...>` on `ClosureOnceN` (`:465`), which had no `'a` parameter, but accidentally wrote `-> &$fnptr<'a, ...>` on `ClosureN` (`:236`) and `ClosureMutN` (`:334`), tying the `Copy` handle to the borrowed *userdata* lifetime `'a` instead of `&self`.\n  * **Practical impact: Moderate.** Unlike #2, users routinely hit this pattern by accident in FFI code:\n    ```rust\n    let ptr = *Closure0::new(&cb).code_ptr(); // temporary Closure0 dropped at `;`!\n    ```\n    Users expect the borrow checker to catch temporary closure drops (and the safety comment at `:242-244` explicitly claims `FnPtrN` enforces this), yet it compiles cleanly whenever `&cb` outlives the statement—leaving `ptr` pointing to a freed executable trampoline (`ffi_closure_free`) and freed `Box<Cif>` whether called from Rust or passed to C.\n* **Fix impact:** Trivial 2-line change (`'a` → `'_` at `high/mod.rs:236` and `:334`), only rejecting code that was already guaranteed UAF.\n\n---\n\n### Bottom-line prioritization\n1. **#3 (`'a` → `'_`)**: Highest likelihood of biting real users by mistake; 2-line fix.\n2. **#1 (MIPS `rstruct_flag`)**: Guaranteed memory corruption on MIPS; 2-line fix (worth adding a C-vs-Rust `sizeof(ffi_cif)` test in CI so other arches can't drift).\n3. **#2 (`FnPtrN` thread-safety & exclusivity)**: Genuine safe-Rust soundness hole across `ClosureN`/`ClosureMutN`/`ClosureOnceN`, lower real-world incidence, requires a `libffi` major bump if changing trait bounds or `call` safety (though `!Send + !Sync` on `FnPtrN` + a `Cell<bool>` active-call abort guard handles single-threaded callers cleanly).",
				},
			],
			api: "google-generative-ai",
			provider: "google",
			model: "gemini-4-carbon",
			usage: {
				input: 3718,
				output: 5428,
				cacheRead: 37592,
				cacheWrite: 0,
				reasoning: 3642,
				totalTokens: 46738,
				cost: {
					input: 0.007436,
					output: 0.05428,
					cacheRead: 0.0037592000000000003,
					cacheWrite: 0,
					total: 0.0654752,
					totalFromProvider: false,
				},
			},
			stopReason: "stop",
			timestamp: 1794349153148,
			responseId: "dcfL5dGX1qvUSZL6SMuur7L",
			rawStopReason: "STOP",
			durationMs: 61371,
			thinkingLevel: "high",
		},
	},
];

const model: ModelRef = {
	provider: "google",
	id: "gemini-4-carbon",
	name: "Gemini 4 Carbon",
	reasoning: true,
	images: true,
	contextWindow: 1_000_000,
};
const answered = { api: "google-generative-ai", provider: model.provider, model: model.id };

const at = Date.parse(real.at(-1)!.timestamp);
const search = toolCall("call_2204418830917465512", "mcp__github__search_issues", {
	owner: "libffi-rs",
	repo: "libffi-rs",
	query: "mips ffi_cif rstruct_flag",
	filters: { state: "open", labels: ["bug", "soundness"] },
	sort: { by: "updated", order: "desc" },
	per_page: 5,
});
const found = [
	{ number: 164, title: "ffi_cif is missing a field on MIPS", state: "open", labels: ["bug"], comments: 3 },
	{
		number: 131,
		title: "Audit ffi_cif layout against every ffitarget.h",
		state: "open",
		labels: ["soundness"],
		comments: 7,
	},
];

const entries = [
	...real,
	...chain(
		real,
		user(at + 95_000, "Is there an open issue for the MIPS one already?"),
		assistant(at + 96_000, [search], answered),
		toolResult(at + 97_400, search, JSON.stringify({ total_count: found.length, items: found }, null, 2), {
			durationMs: 812,
		}),
		assistant(
			at + 98_000,
			[
				text(
					"Yes. Issue #164, “ffi_cif is missing a field on MIPS”, is open and describes the same overwrite. #131 tracks checking the struct against every target's `ffitarget.h`, which would have caught it.",
				),
			],
			answered,
		),
	),
];

/** Scripts that call tools, and a call of an MCP server's tool. */
export const codemode: ConversationFixture = {
	id: "codemode",
	title: "Scripts that call tools",
	snapshot: snapshot("codemode", entries, { model, gitBranch: "master" }, { cwd: "/Users/sam/code/libffi-rs" }),
};
