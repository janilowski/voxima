import { describe, expect, it } from 'vitest';
import type { ReadingDocument } from '../domain/document';
import {
	chunkFractionAtPosition,
	createSpeechChunks,
	findChunkIndex,
	positionAtChunkFraction,
	type SpeechChunk
} from './chunks';

const document: ReadingDocument = {
	schemaVersion: 1,
	id: 'book-1',
	title: 'Chunking',
	language: 'en',
	source: { kind: 'paste' },
	sections: [
		{
			id: 'chapter-1',
			blocks: [
				{ type: 'heading', text: 'Chapter one' },
				{ type: 'paragraph', text: 'First sentence. Second sentence is longer.' }
			]
		},
		{ id: 'chapter-2', blocks: [{ type: 'paragraph', text: 'A separate chapter.' }] }
	]
};

describe('createSpeechChunks', () => {
	it('creates deterministic, bounded chunks without crossing sections', () => {
		const options = { targetCharacters: 18, maxCharacters: 26 };
		const first = createSpeechChunks(document, options);
		const second = createSpeechChunks(document, options);
		const expectedText = document.sections
			.flatMap((section) => section.blocks.map((block) => block.text))
			.join(' ')
			.replace(/\s+/gu, ' ');

		expect(first).toEqual(second);
		expect(first.every((chunk) => chunk.text.length <= options.maxCharacters)).toBe(true);
		expect(
			first
				.map((chunk) => chunk.text)
				.join(' ')
				.replace(/\s+/gu, ' ')
		).toBe(expectedText);
		expect(first.every((chunk) => chunk.range.start.sectionId === chunk.sectionId)).toBe(true);
		expect(first.every((chunk) => chunk.range.end.sectionId === chunk.sectionId)).toBe(true);
		expect(first.map((chunk) => chunk.ordinal)).toEqual(first.map((_, index) => index));
	});

	it('splits an overlong token without corrupting surrogate pairs', () => {
		const emojiDocument: ReadingDocument = {
			...document,
			sections: [{ id: 'emoji', blocks: [{ type: 'paragraph', text: '😀😀😀' }] }]
		};
		const chunks = createSpeechChunks(emojiDocument, {
			targetCharacters: 3,
			maxCharacters: 3
		});

		expect(chunks.map((chunk) => chunk.text).join('')).toBe('😀😀😀');
		expect(chunks.every((chunk) => chunk.text.length <= 3)).toBe(true);
	});

	it('validates chunk size options', () => {
		expect(() => createSpeechChunks(document, { targetCharacters: 20, maxCharacters: 10 })).toThrow(
			'targetCharacters cannot exceed maxCharacters.'
		);
	});
});

describe('chunk positions', () => {
	const chunks: SpeechChunk[] = [
		{
			id: 'first',
			documentId: 'book-1',
			sectionId: 'chapter-1',
			ordinal: 0,
			text: 'Chapter one',
			range: {
				start: { sectionId: 'chapter-1', blockIndex: 0, textOffset: 0 },
				end: { sectionId: 'chapter-1', blockIndex: 0, textOffset: 11 }
			}
		},
		{
			id: 'second',
			documentId: 'book-1',
			sectionId: 'chapter-1',
			ordinal: 1,
			text: 'First sentence.',
			range: {
				start: { sectionId: 'chapter-1', blockIndex: 1, textOffset: 0 },
				end: { sectionId: 'chapter-1', blockIndex: 1, textOffset: 15 }
			}
		}
	];

	it('finds the next chunk at an exact chunk boundary', () => {
		expect(findChunkIndex(chunks, { sectionId: 'chapter-1', blockIndex: 0, textOffset: 4 })).toBe(
			0
		);
		expect(findChunkIndex(chunks, { sectionId: 'chapter-1', blockIndex: 0, textOffset: 11 })).toBe(
			1
		);
		expect(findChunkIndex([], { sectionId: 'chapter-1', blockIndex: 0, textOffset: 0 })).toBe(-1);
	});

	it('maps an audio fraction over text spanning multiple blocks', () => {
		const spanningChunk: SpeechChunk = {
			id: 'spanning',
			documentId: document.id,
			sectionId: 'chapter-1',
			ordinal: 0,
			text: 'apter one First',
			range: {
				start: { sectionId: 'chapter-1', blockIndex: 0, textOffset: 2 },
				end: { sectionId: 'chapter-1', blockIndex: 1, textOffset: 5 }
			}
		};

		expect(positionAtChunkFraction(document, spanningChunk, -1)).toEqual({
			sectionId: 'chapter-1',
			blockIndex: 0,
			textOffset: 2
		});
		expect(positionAtChunkFraction(document, spanningChunk, 0.5)).toEqual({
			sectionId: 'chapter-1',
			blockIndex: 0,
			textOffset: 9
		});
		expect(positionAtChunkFraction(document, spanningChunk, 2)).toEqual({
			sectionId: 'chapter-1',
			blockIndex: 1,
			textOffset: 5
		});
		expect(
			chunkFractionAtPosition(document, spanningChunk, {
				sectionId: 'chapter-1',
				blockIndex: 0,
				textOffset: 9
			})
		).toBe(0.5);
		expect(
			chunkFractionAtPosition(document, spanningChunk, {
				sectionId: 'chapter-1',
				blockIndex: 1,
				textOffset: 5
			})
		).toBe(1);
	});
});
