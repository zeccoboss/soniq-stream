// Removes a leading ID3v2 tag (embedded art, lyrics, comments) from an MP3 buffer.
// Browsers must download the whole tag before the first audio frame, so a ~1 MB
// cover image inside the tag delays playback by ~1 MB.
const stripId3v2 = (buffer) => {
	if (!Buffer.isBuffer(buffer) || buffer.length < 10) return buffer;
	if (buffer.toString("latin1", 0, 3) !== "ID3") return buffer;

	// bytes 6-9: tag size as a "syncsafe" integer (7 bits per byte)
	const size =
		((buffer[6] & 0x7f) << 21) |
		((buffer[7] & 0x7f) << 14) |
		((buffer[8] & 0x7f) << 7) |
		(buffer[9] & 0x7f);
	const hasFooter = (buffer[5] & 0x10) !== 0;
	const end = 10 + size + (hasFooter ? 10 : 0);

	if (end + 2 > buffer.length) return buffer; // nonsense size, leave the file alone
	// Only strip if an MPEG frame (sync bits 0xFFE) starts right after the tag.
	if (buffer[end] !== 0xff || (buffer[end + 1] & 0xe0) !== 0xe0) return buffer;

	return buffer.subarray(end);
};

module.exports = { stripId3v2 };
