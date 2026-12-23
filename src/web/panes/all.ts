// Every pane view of the page: one import per file that registers views with `definePane`. A new view adds its line
// here.

import { conversationPanes } from "../conversation/index.ts";
import { definePane } from "./panes.ts";

for (const view of conversationPanes) definePane(view);
