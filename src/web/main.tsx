// The page's entry: connects to the server, reads the address, and mounts the app into #root.

import "./page.css";
import "./panes/all.ts";
import "./settings/all.ts";
import "./builtin/all.ts";
import { createRoot } from "react-dom/client";
import { App } from "./app/app.tsx";
import { startHostBridge } from "./app/host-bridge.ts";
import { historyRouter } from "./app/router.ts";
import { World } from "./app/world.tsx";
import { StartIntro } from "./intro/start-intro.tsx";
import { keepPasteInFields } from "./kit/keep-focus.ts";
import { armPing } from "./kit/ping.ts";
import { tellTakenOutput } from "./terminal/taken-output.ts";
import { connect } from "./transport/socket.ts";

const connection = connect(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
const router = historyRouter();
startHostBridge(router);
tellTakenOutput(connection);
armPing();
keepPasteInFields();

createRoot(document.getElementById("root")!).render(
	<>
		<World connection={connection} router={router} server={connection}>
			<App />
		</World>
		<StartIntro />
	</>,
);
