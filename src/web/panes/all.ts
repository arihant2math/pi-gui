// Every pane view of the page: one import per file that registers views with `definePane`. A new view adds its line
// here.

import "../canvas/canvas-pane.tsx";
import "../changes/register.ts";
import { conversationPanes } from "../conversation/index.ts";
import "../info/info-pane.tsx";
import "../kernel/register.ts";
import "../side/side-pane.tsx";
import "../subagents/subagent-pane.tsx";
import "../terminal/terminals-pane.tsx";
import "../tree/register.ts";
import { definePane } from "./panes.ts";

for (const view of conversationPanes) definePane(view);
