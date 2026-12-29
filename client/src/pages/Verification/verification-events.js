// client/src/features/verification/verification-events.js
import { authService } from "@zecco/services/api/auth.service.js";
import { router } from "@zecco/routes/router.js";

export const verificationEvents = ({ token, type, setState }) => {
	// ── 1. Auto-run verification on mount ────────────────────────
	const verifyToken = async () => {
		try {
			if (!token) throw new Error("Missing token.");

			// Hit the appropriate endpoint based on type (reset vs register)
			const serviceCall =
				type === "reset"
					? authService.verifyResetToken({ token })
					: authService.verifyRegisterToken({ token });

			await serviceCall;

			// ── SUCCESS ──
			setState("success");

			setTimeout(() => {
				if (type === "reset") {
					router.replace(
						`/auth/forgot-password?step=3&token=${encodeURIComponent(token)}`,
					);
				} else {
					router.replace("/");
				}
			}, 1500);
		} catch (err) {
			// ── ERROR ──
			setState("error", err.message || "Verification failed.");
		}
	};

	verifyToken();

};
