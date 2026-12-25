import { showActionSheet } from "@zecco/components/ActionSheet/ActionSheet.js";
import { showOptionsMenu } from "@zecco/components/OptionsMenu/OptionsMenu";
import { toast } from "@zecco/components/Toast/Toast.js";
import { store } from "@zecco/store/index.js";

const SLEEP_MINUTES = [5, 10, 15, 30, 45, 60];

const getSleepTimerActions = () => {
	const player = store.player;
	const actions = SLEEP_MINUTES.map((min) => ({
		label: `Sleep in ${min} min`,
		icon: "bi-moon-stars",
		onClick: () => {
			player.setSleep(min * 60 * 1000);
			toast({ message: `Music will stop in ${min} min`, type: "success" });
		},
	}));

	if (typeof player.setSleepAfterCurrentTrack === "function") {
		actions.push({
			label: "End of this track",
			icon: "bi-skip-end-circle",
			onClick: () => player.setSleepAfterCurrentTrack(),
		});
	}

	if (player.sleepTimeRemaining > 0) {
		actions.push({
			label: "Cancel sleep timer",
			icon: "bi-x-circle",
			danger: true,
			onClick: () => {
				player.clearSleep();
				toast({ message: "Sleep timer cancelled", type: "info" });
			},
		});
	}

	return actions;
};

export const openSleepTimerSheet = () => {
	showActionSheet({ title: "Sleep timer", actions: getSleepTimerActions() });
};

export const openSleepTimerMenu = (anchorEl) => {
	showOptionsMenu(anchorEl, {
		title: "Sleep timer",
		actions: getSleepTimerActions(),
	});
};
