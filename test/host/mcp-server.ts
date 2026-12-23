// A small MCP server over stdio for the MCP tests: two tools and nothing else.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({ name: "notes", version: "1.0.0" });
const done = async () => ({ content: [{ type: "text" as const, text: "done" }] });
server.registerTool("add_note", { description: "Add a note.\nThe note is kept until the server stops." }, done);
server.registerTool("list_notes", { description: "List the notes." }, done);
await server.connect(new StdioServerTransport());
