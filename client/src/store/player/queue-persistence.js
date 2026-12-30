const QUEUE_PERSIST_MAX = 300;

export const serializeQueue = ({
	queue,
	originalQueue,
	queueIndex,
	source,
	shuffle,
	repeat,
}) => {
	if (!queue.length) return null;

	const start = Math.max(
		0,
		Math.min(
			queueIndex - Math.floor(QUEUE_PERSIST_MAX / 2),
			queue.length - QUEUE_PERSIST_MAX,
		),
	);
	const serializedQueue = queue
		.slice(start, start + QUEUE_PERSIST_MAX)
		.map((track) => {
			const slim = { ...track };
			delete slim.media;
			delete slim.storage;
			return slim;
		});

	return {
		v: 1,
		queue: serializedQueue,
		original: originalQueue.map((track) => track.uuid),
		index: queueIndex - start,
		source: source?.label ?? null,
		shuffle,
		repeat,
	};
};

export const deserializeQueue = (saved, currentUuid) => {
	if (
		saved?.v !== 1 ||
		!Array.isArray(saved.queue) ||
		saved.queue.length > QUEUE_PERSIST_MAX ||
		!saved.queue.some((savedTrack) => savedTrack?.uuid === currentUuid)
	) {
		return null;
	}

	const queue = saved.queue.filter((savedTrack) => savedTrack?.uuid);
	const original = Array.isArray(saved.original)
		? saved.original.map((uuid) =>
				queue.find((savedTrack) => savedTrack.uuid === uuid),
			)
		: [];
	const originalQueue =
		Array.isArray(saved.original) && original.every(Boolean)
			? original
			: [...queue];
	const repeatMode = ["none", "one", "all"].includes(saved.repeat)
		? saved.repeat
		: undefined;

	return {
		queue,
		originalQueue,
		queueIndex: queue.findIndex((savedTrack) => savedTrack.uuid === currentUuid),
		queueSource: saved.source ? { label: saved.source } : null,
		isShuffle: !!saved.shuffle,
		repeatMode,
	};
};
