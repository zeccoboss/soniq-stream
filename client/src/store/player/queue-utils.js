export function removeByUuid(list, uuid) {
	const i = list.findIndex((t) => t.uuid === uuid);
	if (i !== -1) list.splice(i, 1);
	return i;
}

export function shuffleWithPivot(list, pivotUuid) {
	const pivot = pivotUuid ? list.find((t) => t.uuid === pivotUuid) : null;
	const rest = list.filter((t) => t !== pivot);
	for (let i = rest.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[rest[i], rest[j]] = [rest[j], rest[i]];
	}
	return pivot ? [pivot, ...rest] : rest;
}

export function buildQueue(tracks, startIndex, isShuffle) {
	const valid = tracks.filter((t) => t?.uuid);
	const unique = [...new Map(valid.map((t) => [t.uuid, t])).values()];
	const startUuid = tracks[startIndex]?.uuid;
	let start = unique.findIndex((t) => t.uuid === startUuid);
	if (start === -1) start = 0;

	const originalQueue = [...unique];
	if (isShuffle) {
		return {
			queue: shuffleWithPivot(unique, unique[start]?.uuid),
			originalQueue,
			queueIndex: 0,
		};
	}
	return { queue: [...unique], originalQueue, queueIndex: start };
}

export function insertAfterCurrent(
	{ queue, originalQueue, queueIndex, currentUuid },
	track,
) {
	const removedAt = removeByUuid(queue, track.uuid);
	if (removedAt !== -1 && removedAt < queueIndex) {
		queueIndex--; // finger stays on the same song
	}
	queue.splice(queueIndex + 1, 0, track);

	removeByUuid(originalQueue, track.uuid);
	const oCur = originalQueue.findIndex((t) => t.uuid === currentUuid);
	originalQueue.splice(oCur === -1 ? originalQueue.length : oCur + 1, 0, track);
	return queueIndex;
}
