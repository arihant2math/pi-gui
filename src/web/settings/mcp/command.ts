// pi's `/mcp` in the page: without an argument it opens the MCP servers section, which is pi's manager; with one
// (`login`, `logout` or `reconnect` and a server) it is pi's own command, run in the session.

import { hrefOf } from "../../app/router.ts";
import { defineSessionBuiltin } from "../../builtin/builtin.ts";
import { messages } from "./messages.ts";

defineSessionBuiltin({
	slash: { name: "mcp", description: messages.slash, argumentHint: "[login|logout|reconnect server]" },
	run: ({ server, router, session }, args) => {
		if (args) return server.call("session.prompt", { session, text: `/mcp ${args}` });
		router.go(hrefOf(router.place().route, "mcp"));
	},
});
