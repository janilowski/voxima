import type { ReadingDocument, ReadingBlock } from '../domain/document';
import { normalizeSourceText, normalizeSpokenText } from './normalize';
import type { DocumentImportOptions } from './types';

export type PlainTextImportOptions = DocumentImportOptions;

export function importPlainText(options: PlainTextImportOptions): ReadingDocument {
	const normalizedSource = normalizeSourceText(options.content);
	const blocks: ReadingBlock[] = normalizedSource
		.split(/\n[\t ]*\n+/u)
		.map((paragraph) => normalizeSpokenText(paragraph))
		.filter((text) => text.length > 0)
		.map((text) => ({ type: 'paragraph', text }));

	if (blocks.length === 0) {
		throw new Error('Cannot import an empty document.');
	}

	const title = normalizeSpokenText(options.title);
	if (!title) throw new Error('A document title is required.');

	const author = options.author ? normalizeSpokenText(options.author) : undefined;
	const language = options.language ? normalizeSpokenText(options.language) : undefined;

	return {
		schemaVersion: 1,
		id: options.id?.trim() || crypto.randomUUID(),
		title,
		...(author ? { author } : {}),
		...(language ? { language } : {}),
		source: options.source ?? { kind: 'paste' },
		sections: [{ id: 'section-1', blocks }]
	};
}
