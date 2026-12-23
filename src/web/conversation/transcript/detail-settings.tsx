// The Transcript section of the settings modal: the detail level, this device's own, saved at once.

import { ForumIcon } from "@earendil-works/elanor-icons-react/forum";
import { PickRow, RowList } from "../../settings/rows.tsx";
import { defineSettingsSection } from "../../settings/sections.ts";
import type { Detail } from "../model/rows.ts";
import { DETAIL_LEVELS, detailPreference, useDetail } from "./detail.ts";
import { messages } from "./messages.ts";

function TranscriptSettings() {
	const detail = useDetail();
	return (
		<RowList>
			<PickRow
				label={messages.detail}
				description={messages.detailHint}
				options={DETAIL_LEVELS.map((level) => ({ value: String(level), label: messages.detailLevel(level) }))}
				value={String(detail)}
				onPick={(value) => detailPreference.write(Number(value) as Detail)}
			/>
		</RowList>
	);
}

defineSettingsSection({
	id: "transcript",
	title: messages.transcript,
	icon: ForumIcon,
	component: TranscriptSettings,
});
