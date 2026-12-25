import { router } from "@zecco/routes/router.js";
import { store } from "@zecco/store/index.js";
import { toast } from "@zecco/components/Toast/Toast.js";

export const requireAuth = (actionLabel) => {
	if (store.auth?.isLoggedIn) return true;

	toast({
		message: `Log in to ${actionLabel}`,
		type: "warning",
		action: {
			label: "Log in",
			onClick: () => router.navigate("/auth/login"),
		},
	});
	return false;
};
