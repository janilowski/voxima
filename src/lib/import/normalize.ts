const namedEntities: Record<string, string> = {
	amp: '&',
	apos: "'",
	gt: '>',
	lt: '<',
	nbsp: ' ',
	quot: '"'
};

export function normalizeSourceText(content: string): string {
	return content
		.replace(/^\uFEFF/, '')
		.replace(/\r\n?/g, '\n')
		.normalize('NFC');
}

export function normalizeSpokenText(content: string): string {
	return decodeHtmlEntities(content).replace(/\s+/gu, ' ').trim().normalize('NFC');
}

function decodeHtmlEntities(content: string): string {
	return content.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/giu, (entity, body: string) => {
		if (!body.startsWith('#')) return namedEntities[body.toLowerCase()] ?? entity;

		const hexadecimal = body[1]?.toLowerCase() === 'x';
		const value = Number.parseInt(body.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
		if (!Number.isInteger(value) || value < 0 || value > 0x10ffff) return entity;

		try {
			return String.fromCodePoint(value);
		} catch {
			return entity;
		}
	});
}
