/** biome-ignore-all lint/suspicious/useIterableCallbackReturn: <Stop the error> */

import { escapeHtml } from "@zecco/pages/Library/library.helpers.js";
import {
	closeOverlay,
	forgetOverlay,
	pushOverlay,
} from "@zecco/core/overlay-history.js";

let panelPushed = false;

const closeDetailVisual = () => {
	const root = document.querySelector(".settings-section-mobile");
	const mainContent = document.getElementById("settings-mob-content");
	const detailView = document.getElementById("settings-mob-detail");

	if (mainContent && detailView) {
		root?.classList.remove("is-detail-open");
		mainContent?.classList.add("is-active");
		detailView?.classList.remove("is-active");
	}
};

const onPanelPop = () => {
	panelPushed = false;
	closeDetailVisual();
};

export const filterSettingsPanels = (panel) => {
	const navItems = document.querySelectorAll(".settings-nav-item");
	const panels = document.querySelectorAll(".settings-panel");

	if (!navItems.length || !panels.length) {
		return;
	}

	// Reset states
	navItems.forEach((item) => item.classList.remove("active-settings-nav"));
	panels.forEach((p) => p.classList.remove("active-settings-panel"));

	// Set active
	const activeNav = document.querySelector(`[data-panel="${panel}"]`);
	const activePanel = document.getElementById(`settings-panel-${panel}`);

	if (activeNav) {
		activeNav.classList.add("active-settings-nav");
	}
	if (activePanel) {
		activePanel.classList.add("active-settings-panel");
	}
};

export const showMobPanel = (panelId, settingsData, userData) => {
	const root = document.querySelector(".settings-section-mobile");
	const mainContent = document.getElementById("settings-mob-content");
	const detailView = document.getElementById("settings-mob-detail");
	const detailTitle = document.getElementById("settings-mob-detail-title");
	const detailBody = document.getElementById("settings-mob-detail-body");

	if (!mainContent || !detailView || !detailBody) {
		return;
	}

	// Dynamic Title Update
	const titles = {
		profile: "Edit Profile",
		password: "Password",
		privacy: "Privacy",
		appearance: "Appearance",
		notifications: "Notifications",
		track: "Audio",
		language: "Language & Region",
		delete: "Delete Account",
		logout: "Logout",
	};
	if (detailTitle) detailTitle.textContent = titles[panelId] || "Settings";

	// Inject specific panel HTML based on panelId
	const panelContent = renderPanel(panelId, settingsData, userData);
	if (panelContent) {
		detailBody.innerHTML = panelContent;
	}

	// Swap visibility with a polished slide transition
	root?.classList.add("is-detail-open");
	mainContent?.classList.remove("is-active");
	detailView?.classList.add("is-active");
	if (!panelPushed) {
		panelPushed = true;
		pushOverlay(onPanelPop);
	}
};

export const hideMobPanel = () => {
	closeDetailVisual();
	if (panelPushed) {
		panelPushed = false;
		closeOverlay(onPanelPop);
	}
};

export const releaseMobPanel = () => {
	if (panelPushed) {
		panelPushed = false;
		forgetOverlay(onPanelPop);
	}
};

// ── Panel content factories for mobile ──
export const renderPanel = (panelId, settingsData = {}, userData = {}) => {
	const buildOptions = (options, selectedValue) =>
		options
			.map(
				([value, label]) =>
					`<option value="${value}"${value === selectedValue ? " selected" : ""}>${label}</option>`,
			)
			.join("");
	const selectedTheme = (settingsData?.theme ?? "system").toLowerCase();
	const panels = {
		profile: `
			<form class="settings-form" id="settings-profile-form" novalidate>
				<div class="settings-field">
					<label class="settings-field-label" for="settings-profile-username">Username</label>
					<input type="text" class="settings-input" id="settings-profile-username" name="username" value="${escapeHtml(userData?.username ?? "")}" placeholder="Choose a username" minlength="3" maxlength="30" autocomplete="username" required />
					<p class="settings-field-error" data-error-for="username" hidden></p>
				</div>
				<div class="settings-field">
					<label class="settings-field-label" for="settings-profile-first-name">First name</label>
					<input type="text" class="settings-input" id="settings-profile-first-name" name="firstName" value="${escapeHtml(userData?.firstName ?? "")}" placeholder="Enter your first name" maxlength="50" autocomplete="given-name" />
					<p class="settings-field-error" data-error-for="firstName" hidden></p>
				</div>
				<div class="settings-field">
					<label class="settings-field-label" for="settings-profile-last-name">Last name</label>
					<input type="text" class="settings-input" id="settings-profile-last-name" name="lastName" value="${escapeHtml(userData?.lastName ?? "")}" placeholder="Enter your last name" maxlength="50" autocomplete="family-name" />
					<p class="settings-field-error" data-error-for="lastName" hidden></p>
				</div>
				<div class="settings-field">
					<label class="settings-field-label" for="settings-profile-bio">Bio</label>
					<textarea class="settings-input settings-profile-bio-input" id="settings-profile-bio" name="bio" placeholder="Tell people a little about yourself" maxlength="300" rows="4">${escapeHtml(userData?.bio ?? "")}</textarea>
					<p class="settings-field-error" data-error-for="bio" hidden></p><p class="settings-bio-counter">${(userData?.bio ?? "").length}/300</p>
				</div>
				<button type="submit" class="settings-btn-accent" id="settings-profile-submit" disabled>Save Profile</button>
			</form>
		`,
		password: `
			<div class="settings-form">
				<div class="settings-field">
					<label class="settings-field-label">Current password</label>
					<input type="password" class="settings-input" id="settings-pwd-current" placeholder="Enter current password" />
				</div>
				<div class="settings-field">
					<label class="settings-field-label">New password</label>
					<input type="password" class="settings-input" id="settings-pwd-new" placeholder="Create new password" />
					<div class="settings-pwd-strength" id="settings-pwd-strength-mob">
						<div class="settings-pwd-bars">
							<div class="settings-pwd-bar"></div>
							<div class="settings-pwd-bar"></div>
							<div class="settings-pwd-bar"></div>
							<div class="settings-pwd-bar"></div>
						</div>
						<span class="settings-pwd-label">Enter a password</span>
					</div>
				</div>
				<div class="settings-field">
					<label class="settings-field-label">Confirm new password</label>
					<input type="password" class="settings-input" id="settings-pwd-confirm" placeholder="Repeat new password" />
				</div>
				<button class="settings-btn-accent" id="settings-pwd-submit">Update Password</button>
			</div>
		`,
		privacy: `
			<div class="settings-group">
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-blue"><i class="bi bi-globe2"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">Profile visibility</div>
							<div class="settings-item-sub">Who can see your profile</div>
						</div>
					</div>
					<div class="settings-item-right">
						<select class="settings-inline-select" id="settings-privacy-visibility">
							<option value="public" ${settingsData?.visibility === "public" ? "selected" : ""}>Public</option>
							<option value="followers" ${settingsData?.visibility === "followers" ? "selected" : ""}>Followers only</option>
							<option value="private" ${settingsData?.visibility === "private" ? "selected" : ""}>Private</option>
						</select>
					</div>
				</div>
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-purple"><i class="bi bi-activity"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">Show listening activity</div>
							<div class="settings-item-sub">Let followers see what you play</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.privacy?.showListeningActivity ? "on" : ""}" id="settings-toggle-activity" role="switch" aria-checked="${settingsData?.privacy?.showListeningActivity ? "true" : "false"}" tabindex="0"></div>
				</div>
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-green"><i class="bi bi-people"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">Show follower count</div>
							<div class="settings-item-sub">Display your follower count publicly</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.privacy?.showFollowers ? "on" : ""}" id="settings-toggle-followers" role="switch" aria-checked="${settingsData?.privacy?.showFollowers ? "true" : "false"}" tabindex="0"></div>
				</div>
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-orange"><i class="bi bi-heart"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">Show liked tracks</div>
							<div class="settings-item-sub">Let others see tracks you've liked</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.privacy?.showLikes ? "on" : ""}" id="settings-toggle-likes" role="switch" aria-checked="${settingsData?.privacy?.showLikes ? "true" : "false"}" tabindex="0"></div>
				</div>
			</div>
		`,
		appearance: `
			<div class="settings-group-label">Theme</div>
			<div class="settings-theme-btns-mobile">
				<button class="settings-theme-btn${selectedTheme === "dark" ? " theme-selected" : ""}" data-theme="Dark">
					<i class="bi bi-moon-fill"></i> Dark
				</button>
				<button class="settings-theme-btn${selectedTheme === "light" ? " theme-selected" : ""}" data-theme="Light">
					<i class="bi bi-sun-fill"></i> Light
				</button>
				<button class="settings-theme-btn${selectedTheme === "system" ? " theme-selected" : ""}" data-theme="System">
					<i class="bi bi-laptop"></i> System
				</button>
			</div>
		`,
		notifications: `
			<div class="settings-group">
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-yellow"><i class="bi bi-person-plus"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">New followers</div>
							<div class="settings-item-sub">When someone follows you</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.notifications?.followers ? "on" : ""}" id="settings-notif-followers" role="switch" aria-checked="${settingsData?.notifications?.followers ? "true" : "false"}" tabindex="0"></div>
				</div>
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-green"><i class="bi bi-cloud-upload"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">New upload</div>
							<div class="settings-item-sub">From artists you follow</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.notifications?.uploads ? "on" : ""}" id="settings-notif-upload" role="switch" aria-checked="${settingsData?.notifications?.uploads ? "true" : "false"}" tabindex="0"></div>
				</div>
				<div class="settings-item">
					<div class="settings-item-left">
						<div class="settings-item-icon si-pink"><i class="bi bi-heart"></i></div>
						<div class="settings-item-text">
							<div class="settings-item-title">Likes on your tracks</div>
							<div class="settings-item-sub">When someone likes your music</div>
						</div>
					</div>
					<div class="settings-toggle ${settingsData?.notifications?.likes ? "on" : ""}" id="settings-notif-likes" role="switch" aria-checked="${settingsData?.notifications?.likes ? "true" : "false"}" tabindex="0"></div>
				</div>
			</div>
		`,
		track: `
			<div class="settings-group-label">Streaming quality</div>
			<div class="settings-select-wrap" style="margin-bottom: 16px">
				<select class="settings-select" id="settings-track-quality">
					${buildOptions(
						[
							["auto", "Auto (recommended)"],
							["low", "Low — 96 kbps"],
							["normal", "Normal — 160 kbps"],
							["high", "High — 320 kbps"],
						],
						settingsData?.preferredTrackQuality ?? "auto",
					)}
				</select>
			</div>
			<div class="settings-group-label">Equalizer</div>
			<div class="settings-item">
				<div class="settings-item-left">
					<div class="settings-item-icon si-green"><i class="bi bi-sliders"></i></div>
					<div class="settings-item-text">
						<div class="settings-item-title">Enable equalizer</div>
						<div class="settings-item-sub">Adjust bass, mid, and treble</div>
					</div>
				</div>
				<div class="settings-toggle ${settingsData?.equalizerEnabled ? "on" : ""}" id="settings-toggle-eq" role="switch" aria-checked="${settingsData?.equalizerEnabled ? "true" : "false"}" tabindex="0"></div>
			</div>
		`,
		language: `
			<div class="settings-group-label">Language</div>
			<div class="settings-select-wrap" style="margin-bottom:16px">
				<select class="settings-select" id="settings-language">
					${buildOptions(
						[
							["en", "English"],
							["yo", "Yoruba"],
							["ig", "Igbo"],
							["ha", "Hausa"],
							["pcm", "Pidgin"],
						],
						settingsData?.language ?? "en",
					)}
				</select>
			</div>
			<div class="settings-group-label">Region</div>
			<div class="settings-select-wrap">
				<select class="settings-select" id="settings-region">
					${buildOptions(
						[
							["NG", "Nigeria"],
							["GH", "Ghana"],
							["KE", "Kenya"],
							["ZA", "South Africa"],
							["GB", "United Kingdom"],
							["US", "United States"],
						],
						settingsData?.region ?? "NG",
					)}
				</select>
			</div>
		`,
		logout: `
			<div style="text-align: center; padding: 20px;">
				<p>You are about to end your session on this device.</p>
				<button class="settings-btn-logout" id="settings-logout-btn" style="margin-top: 16px;">
					<i class="bi bi-box-arrow-right"></i>
					Logout
				</button>
			</div>
		`,
		delete: `
			<div class="settings-danger-zone">
				<div class="settings-danger-text">
					<p class="settings-danger-title">Delete Account</p>
					<p class="settings-danger-sub">
						Permanently delete your account and all associated data.
						Tracks, playlists, followers, and history. This cannot be undone.
					</p>
				</div>
				<div class="settings-delete-actions">
					<label class="settings-field-label" for="settings-delete-password">Confirm your password</label>
					<input type="password" class="settings-input" id="settings-delete-password" autocomplete="current-password" />
					<button class="settings-danger-btn" id="settings-delete-btn">Delete Account</button>
				</div>
			</div>
		`,
	};

	return panels[panelId] || null;
};
