// The fixture page: draws views over recorded states, without a server.

import "../page.css";
import { CSPProvider, EmptyState, Layout } from "@earendil-works/elanor-react";
import { createRoot } from "react-dom/client";

createRoot(document.getElementById("root")!).render(
	<CSPProvider disableStyleElements>
		<Layout.Root>
			<Layout.Main>
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={1}>Pi</EmptyState.Title>
							<EmptyState.Description>The page is not built yet.</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			</Layout.Main>
		</Layout.Root>
	</CSPProvider>,
);
