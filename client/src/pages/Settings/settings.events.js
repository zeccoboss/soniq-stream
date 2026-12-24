// @zecco/features/settings/settings.events.js
import { themeManager } from "@zecco/core/theme-manager.js";
import { networkHandler } from "@zecco/core/network-handler.js";
import { store } from "@zecco/store/index.js";
import { authService } from "@zecco/services/api/auth.service.js";
import { router } from "@zecco/routes/router.js";
import meService from "@zecco/services/api/me.service.js";
import { toast } from "@zecco/components/Toast/Toast.js";
import { showModal, hideModal } from "@zecco/components/Modal/Modal.js";
import {
	filterSettingsPanels,
	showMobPanel,
	hideMobPanel,
} from "./settings.helpers.js";
import { getField } from "./settings.fields.js";
import { buildPatch, getPath } from "@zecco/utils/object-path.js";

export const settingsEvents = (
	root,
	{ state, setState, userData, settingsData },
) => {
	// Prevent duplicate event bindings on re-renders
	if (root.hasAttribute("data-events-bound")) return;
	root.setAttribute("data-events-bound", "true");
	if (root.querySelector("#settings-profile-editor")) {
		const params = new URLSearchParams(window.location.search);
		if (params.get("panel") === "profile" && (params.get("edit") === "1" || !params.has("edit"))) {
			root.querySelector("#settings-profile-editor").hidden = false;
			root.querySelector("#settings-profile-actions")?.setAttribute("hidden", "");
		}
	}

	// ── Form submission handlers ──
	const handlePasswordChange = async (e, submitBtn) => {
		e.preventDefault();

		if (networkHandler.getStatus() === "offline") {
			toast({
				message: "Internet connection required to change password.",
				type: "error",
				duration: 4000,
			});
			return;
		}

		const currentPwdInput = root.querySelector("#settings-pwd-current");
		const newPwdInput = root.querySelector("#settings-pwd-new");
		const confirmPwdInput = root.querySelector("#settings-pwd-confirm");

		const currentPwd = currentPwdInput?.value;
		const newPwd = newPwdInput?.value;
		const confirmPwd = confirmPwdInput?.value;

		if (!currentPwd || !newPwd || !confirmPwd) {
			toast({
				message: "Please fill all password fields.",
				type: "warning",
			});
			return;
		}

		if (newPwd !== confirmPwd) {
			toast({ message: "New passwords do not match.", type: "error" });
			return;
		}

		const originalText = submitBtn.textContent;
		submitBtn.textContent = "Updating...";
		submitBtn.disabled = true;

		try {
			await meService.changePassword(currentPwd, newPwd);
			toast({ message: "Password updated successfully!", type: "success" });

			currentPwdInput.value = "";
			newPwdInput.value = "";
			confirmPwdInput.value = "";
		} catch (err) {
			console.error("Password change error:", err);
			toast({
				message:
					err?.status === 400
						? "Current password is incorrect."
						: err?.message || "Failed to update password.",
				type: "error",
			});
		} finally {
			submitBtn.textContent = originalText;
			submitBtn.disabled = false;
		}
	};

	const handleProfileSave = async (form) => {
		const formData = new FormData(form);
		const fields = {
			username: String(formData.get("username") ?? "").trim(),
			bio: String(formData.get("bio") ?? "").trim(),
			firstName: String(formData.get("firstName") ?? "").trim(),
			lastName: String(formData.get("lastName") ?? "").trim(),
		};
		const errors = {};
		if (!/^[a-zA-Z0-9_]{3,30}$/.test(fields.username)) errors.username = "Use 3–30 letters, numbers, or underscores.";
		if (fields.firstName.length > 50) errors.firstName = "First name must be 50 characters or fewer.";
		if (fields.lastName.length > 50) errors.lastName = "Last name must be 50 characters or fewer.";
		if (fields.bio.length > 300) errors.bio = "Bio must be 300 characters or fewer.";
		const showFieldError = (name, message) => {
			const input = form.elements.namedItem(name);
			const error = form.querySelector(`[data-error-for="${name}"]`);
			input?.classList.toggle("settings-input--error", Boolean(message));
			if (error) { error.textContent = message || ""; error.hidden = !message; }
		};
		form.querySelectorAll("[data-error-for]").forEach((el) => showFieldError(el.dataset.errorFor, errors[el.dataset.errorFor]));
		if (Object.keys(errors).length) {
			form.elements.namedItem(Object.keys(errors)[0])?.focus();
			return;
		}
		if (networkHandler.getStatus() === "offline") {
			toast({ message: "Internet connection required to update your profile.", type: "error" });
			return;
		}

		const submitButton = form.querySelector("#settings-profile-submit");
		const originalText = submitButton?.textContent ?? "Save Profile";
		if (submitButton) {
			submitButton.disabled = true;
			submitButton.textContent = "Saving...";
		}
		try {
			const response = await meService.updateProfile(fields);
			if (!response?.success) throw new Error(response?.message || "Profile update failed.");
			const updatedUser = response.data;
			store.auth.updateUser(updatedUser);
			root.__settingsUserData = {
				...(root.__settingsUserData ?? {}),
				...updatedUser,
			};
			updateProfileDirtyState(form);
			const displayName = root.querySelector(
				"#settings-mob-display-name, #settings-display-name",
			);
			if (displayName) displayName.textContent = updatedUser.username ?? fields.username;
			toast({ message: "Profile updated successfully.", type: "success" });
			const editor = root.querySelector("#settings-profile-editor");
			if (editor) {
				editor.hidden = true;
				root.querySelector("#settings-profile-actions")?.removeAttribute("hidden");
			}
		} catch (err) {
			const responseData = err?.response?.data ?? err?.data ?? err?.original?.response?.data;
			const serverErrors = responseData?.errors;
			if (Array.isArray(serverErrors) && serverErrors.length) {
				let firstInvalidField = null;
				let hasUnmapped = false;
				for (const item of serverErrors) {
					if (["username", "firstName", "lastName", "bio"].includes(item.field)) {
						showFieldError(item.field, item.message);
						firstInvalidField ??= item.field;
					}
					else hasUnmapped = true;
				}
				if (firstInvalidField) form.elements.namedItem(firstInvalidField)?.focus();
				if (hasUnmapped) toast({ message: responseData?.message || err?.message || "Failed to update profile.", type: "error" });
			} else toast({ message: err?.message || "Failed to update profile.", type: "error" });
		} finally {
			if (submitButton) {
				updateProfileDirtyState(form);
				submitButton.textContent = originalText;
			}
		}
	};

	const updateProfileDirtyState = (form) => {
		const user = root.__settingsUserData ?? userData ?? {};
		const dirty = ["username", "firstName", "lastName", "bio"].some((name) => String(form.elements.namedItem(name)?.value ?? "").trim() !== String(user[name] ?? ""));
		const button = form.querySelector("#settings-profile-submit");
		if (button) button.disabled = !dirty;
	};

	const handleLogout = async () => {
		showModal({
			title: "Logout",
			message: "Are you sure you want to end your session on this device?",
			type: "warning",
			confirmLabel: "Yes, Logout",
			cancelLabel: "Cancel",
			onConfirm: async () => {
				await setState("loading");
				try {
					await authService.logout();
				} catch (err) {
					// Server unreachable or account gone: we still end the session locally
					console.warn(
						"[Logout] server call failed, clearing locally:",
						err?.message,
					);
				}
				store.clearAll();
				hideModal();
				router.replace("/auth/login");
				toast({ message: "You have been logged out.", type: "info" });
			},
		});
	};

	const handleDeleteAccount = async () => {
		const password =
			root.querySelector("#settings-delete-password")?.value ?? "";
		if (!password.trim()) {
			toast({ message: "Enter your password to continue", type: "warning" });
			return;
		}

		if (networkHandler.getStatus() === "offline") {
			toast({
				message: "Internet connection required to delete account.",
				type: "error",
				duration: 4000,
			});
			return;
		}

		showModal({
			title: "Delete Account?",
			message:
				"This action cannot be undone. All your tracks, playlists, followers, and data will be permanently deleted.",
			type: "danger",
			confirmLabel: "Delete Account",
			cancelLabel: "Cancel",
			onConfirm: async () => {
				try {
					await setState("loading");
					await meService.deleteAccount(store.auth.user?.uuid, password);
					store.clearAll();
					hideModal();
					toast({
						message: "Your account has been permanently deleted.",
						type: "info",
					});
					router.replace("/auth/login");
				} catch (err) {
					console.error("Delete account error:", err);
					if (err?.status === 401) {
						await setState("content");
						toast({ message: "Incorrect password", type: "error" });
						return;
					}
					toast({
						message:
							"Failed to delete account: " +
							(err?.message || "Unknown error"),
						type: "error",
					});
					await setState("content");
				}
			},
		});
	};

	// ── Theme changes ──
	const handleThemeChange = async (theme) => {
		try {
			const formattedTheme =
				theme.charAt(0).toUpperCase() + theme.slice(1).toLowerCase();
			const themeMethod = `set${formattedTheme}`;

			const ok = await saveSettingValue(
				"theme",
				theme.toLowerCase(),
				"Theme",
			);
			if (!ok) return;
			if (themeManager[themeMethod]) themeManager[themeMethod]();
			updateVisualSelection(root, theme);

			const themePlaceholder = root.querySelector(
				"[data-theme-placeholder]",
			);
			if (themePlaceholder) themePlaceholder.textContent = formattedTheme;

			toast({
				message: `Theme changed to ${formattedTheme}`,
				type: "success",
			});
		} catch (err) {
			console.error("Theme change error:", err);
			toast({ message: "Failed to change theme.", type: "error" });
		}
	};

	// ── Settings save handlers (Strict Network Check) ──
	const saveSettingValue = async (key, value, friendlyName = "Setting") => {
		if (networkHandler.getStatus() === "offline") {
			toast({
				message: `Cannot update ${friendlyName} while offline.`,
				type: "error",
				duration: 3000,
			});
			return false; // Return false to indicate failure so UI can revert if necessary
		}

		try {
			const patch = buildPatch(key, value);
			const response = await meService.updateSettings(patch);
			if (!response?.success)
				throw new Error(response?.message || "Setting update failed");
			const saved = response.data;
			store.auth.updateSettings(saved ?? patch);
			root.__settingsData = store.auth.settings;
			toast({
				message: `${friendlyName} updated successfully.`,
				type: "success",
			});
			return true;
		} catch (err) {
			console.error(`Save ${key} error:`, err);
			toast({ message: `Failed to update ${friendlyName}.`, type: "error" });
			return false;
		}
	};

	let settingsSearchTimer;
	const filterMobileSettings = (query = "") => {
		const normalizedQuery = query.toLowerCase().trim();
		let visibleCount = 0;
		root.querySelectorAll(".settings-mob-group").forEach((group) => {
			let groupVisibleCount = 0;
			group.querySelectorAll(".settings-mob-row").forEach((row) => {
				const label = row.querySelector(".settings-mob-row-label")?.textContent ?? "";
				const matches =
					!normalizedQuery ||
					label.toLowerCase().includes(normalizedQuery) ||
					(row.dataset.keywords ?? "").toLowerCase().includes(normalizedQuery);
				row.hidden = !matches;
				if (matches) groupVisibleCount++;
			});
			group.hidden = groupVisibleCount === 0;
			const groupLabel = group.previousElementSibling;
			if (groupLabel?.classList.contains("settings-mob-group-label"))
				groupLabel.hidden = groupVisibleCount === 0;
			visibleCount += groupVisibleCount;
		});
		const emptyState = root.querySelector("#settings-mob-search-empty");
		if (emptyState) emptyState.hidden = visibleCount > 0;
	};

	const closeMobileSettingsSearch = () => {
		clearTimeout(settingsSearchTimer);
		const headerMain = root.querySelector(".settings-mob-header-main");
		const searchBar = root.querySelector(".settings-mob-searchbar");
		const input = root.querySelector("#settings-mob-search-input");
		if (input) input.value = "";
		const clearButton = root.querySelector("#settings-mob-search-clear");
		if (clearButton) clearButton.hidden = true;
		filterMobileSettings();
		if (headerMain) headerMain.hidden = false;
		if (searchBar) searchBar.hidden = true;
	};

	// ── Master Click Handler ──
	root.addEventListener("click", async (e) => {
		const searchButton = e.target.closest("#settings-mob-search-btn");
		if (searchButton) {
			const headerMain = root.querySelector(".settings-mob-header-main");
			const searchBar = root.querySelector(".settings-mob-searchbar");
			if (headerMain) headerMain.hidden = true;
			if (searchBar) searchBar.hidden = false;
			root.querySelector("#settings-mob-search-input")?.focus();
			return;
		}

		if (e.target.closest("#settings-mob-search-clear")) {
			const input = root.querySelector("#settings-mob-search-input");
			if (input) {
				input.value = "";
				filterMobileSettings();
				root.querySelector("#settings-mob-search-clear").hidden = true;
				input.focus();
			}
			return;
		}

		if (e.target.closest("#settings-mob-search-close")) {
			closeMobileSettingsSearch();
			return;
		}

		// 1. Theme buttons
		const themeBtn = e.target.closest(".settings-theme-btn");
		if (themeBtn) {
			const theme = themeBtn.dataset.theme;
			if (theme) handleThemeChange(theme);
			return;
		}

		// 2. Desktop Layout Panel View Switching
		const desktopNav = e.target.closest(".settings-nav-item");
		if (desktopNav) {
			const panel = desktopNav.dataset.panel;
			if (panel) {
				filterSettingsPanels(panel);
				if (panel === "password")
					root.querySelector("#settings-pwd-current")?.focus();
			}
			return;
		}

		// 3. Mobile Layout Sliding Transitions
		const mobileRow = e.target.closest(".settings-mob-row");
		if (mobileRow) {
			const panel = mobileRow.dataset.panel;
			if (panel) {
				closeMobileSettingsSearch();
				showMobPanel(
					panel,
					root.__settingsData ?? settingsData,
					root.__settingsUserData ?? userData,
				);
			}
			return;
		}

		const mobileBack = e.target.closest(".settings-mob-back-btn");
		if (mobileBack) {
			hideMobPanel();
			return;
		}

		// 4. Cross-Component Navigations
		const changePwdLink = e.target.closest("#settings-change-pwd-link");
		if (changePwdLink) {
			closeMobileSettingsSearch();
			filterSettingsPanels("password");
			showMobPanel(
				"password",
				root.__settingsData ?? settingsData,
				root.__settingsUserData ?? userData,
			);
			setTimeout(
				() => root.querySelector("#settings-pwd-current")?.focus(),
				100,
			);
			return;
		}

		const editProfileLink = e.target.closest("#settings-edit-profile-btn");
		if (editProfileLink) {
			const editor = root.querySelector("#settings-profile-editor");
			if (editor) {
				root.querySelector("#settings-profile-actions")?.setAttribute("hidden", "");
				editor.hidden = false;
				return;
			}
			closeMobileSettingsSearch();
			filterSettingsPanels("profile");
			showMobPanel(
				"profile",
				root.__settingsData ?? settingsData,
				root.__settingsUserData ?? userData,
			);
			return;
		}
		if (e.target.closest("#settings-profile-editor-back")) {
			root.querySelector("#settings-profile-editor").hidden = true;
			root.querySelector("#settings-profile-actions")?.removeAttribute("hidden");
			return;
		}

		// 5. Action Buttons
		const logoutBtn = e.target.closest("#settings-logout-btn");
		if (logoutBtn) {
			handleLogout();
			return;
		}

		const deleteBtn = e.target.closest("#settings-delete-btn");
		if (deleteBtn) {
			handleDeleteAccount();
			return;
		}

		const pwdSubmitBtn = e.target.closest("#settings-pwd-submit");
		if (pwdSubmitBtn) {
			handlePasswordChange(e, pwdSubmitBtn);
			return;
		}

		// 6. Toggles
		const toggle = e.target.closest(".settings-toggle");
		if (toggle) {
			// Strict network check before allowing visual state change
			if (networkHandler.getStatus() === "offline") {
				toast({
					message: "Cannot change settings while offline.",
					type: "error",
				});
				return;
			}

			const isNow = !toggle.classList.contains("on");

			const settingData = getField(toggle.id);
			if (settingData) {
				// Optimistically toggle UI
				toggle.classList.toggle("on");
				toggle.setAttribute("aria-checked", isNow ? "true" : "false");

				const success = await saveSettingValue(
					settingData.path,
					isNow,
					settingData.label,
				);

				// Revert UI if the network request failed
				if (!success && networkHandler.getStatus() === "online") {
					toggle.classList.toggle("on");
					toggle.setAttribute("aria-checked", !isNow ? "true" : "false");
				}
			}
			return;
		}
	});

	root.addEventListener("submit", async (e) => {
		if (!e.target.matches("#settings-profile-form")) return;
		e.preventDefault();
		await handleProfileSave(e.target);
	});

	root.addEventListener("input", (e) => {
		if (e.target.closest("#settings-profile-form") && ["username", "firstName", "lastName", "bio"].includes(e.target.name)) {
			const form = e.target.form;
			const error = form.querySelector(`[data-error-for="${e.target.name}"]`);
			e.target.classList.remove("settings-input--error");
			if (error) { error.hidden = true; error.textContent = ""; }
			if (e.target.name === "bio") {
				const counter = form.querySelector(".settings-bio-counter");
				if (counter) counter.textContent = `${e.target.value.length}/300`;
			}
			updateProfileDirtyState(form);
		}
		if (!e.target.matches("#settings-mob-search-input")) return;
		const input = e.target;
		const clearButton = root.querySelector("#settings-mob-search-clear");
		if (clearButton) clearButton.hidden = !input.value;
		clearTimeout(settingsSearchTimer);
		settingsSearchTimer = setTimeout(
			() => filterMobileSettings(input.value),
			120,
		);
	});

	root.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !root.querySelector(".settings-mob-searchbar")?.hidden) {
			e.preventDefault();
			closeMobileSettingsSearch();
		}
	});

	root.addEventListener("keydown", (e) => {
		if (
			(e.key === "Enter" || e.key === " ") &&
			e.target.matches(".settings-toggle[role='switch']")
		) {
			e.preventDefault();
			e.target.click();
		}
	});

	// ── Master Change Handler for Selects ──
	root.addEventListener("change", async (e) => {
		const targetId = e.target.id;
		const val = e.target.value;

		// If offline, block the change and revert the select to its previous state (or warn user)
		if (networkHandler.getStatus() === "offline") {
			toast({
				message: "Cannot update preferences while offline.",
				type: "error",
			});
			return;
		}

		const field = getField(targetId);
		if (!field) return;
		const previous = getPath(root.__settingsData ?? {}, field.path);
		const saved = await saveSettingValue(field.path, val, field.label);
		if (!saved && previous !== undefined) e.target.value = previous;
	});

};

const updateVisualSelection = (root, activeTheme) => {
	const themeButtons = root.querySelectorAll(".settings-theme-btn");
	themeButtons.forEach((btn) => {
		if (btn.dataset.theme?.toLowerCase() === activeTheme.toLowerCase()) {
			btn.classList.add("theme-selected");
		} else {
			btn.classList.remove("theme-selected");
		}
	});
};
