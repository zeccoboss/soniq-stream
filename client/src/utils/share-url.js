export const buildShareUrl = (kind, uuid) => {
	if (import.meta.env.PROD) {
		const path = kind === "track" ? `/s/t/${uuid}` : `/s/p/${uuid}`;
		return `${location.origin}${path}`;
	}

	const path =
		kind === "track"
			? `/?track=${uuid}`
			: `/playlist?identifier=${uuid}`;
	return `${location.origin}${path}`;
};
