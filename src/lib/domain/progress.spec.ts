import { describe, expect, it } from 'vitest';
import type { ReadingDocument } from './document';
import { clampPosition, positionFromFraction, progressFraction } from './progress';

const document: ReadingDocument = {
	schemaVersion: 1,
	id: 'document-1',
	title: 'Test',
	source: { kind: 'paste' },
	sections: [
		{
			id: 'section-1',
			blocks: [
				{ type: 'heading', text: 'abcd' },
				{ type: 'paragraph', text: 'ef' }
			]
		},
		{ id: 'section-2', blocks: [{ type: 'paragraph', text: 'ghij' }] }
	]
};

describe('canonical text progress', () => {
	it('clamps offsets and stale section identifiers to readable content', () => {
		expect(
			clampPosition(document, { sectionId: 'missing', blockIndex: 99, textOffset: 99 })
		).toEqual({ sectionId: 'section-1', blockIndex: 1, textOffset: 2 });
		expect(
			clampPosition(document, { sectionId: 'section-2', blockIndex: -4, textOffset: -2 })
		).toEqual({ sectionId: 'section-2', blockIndex: 0, textOffset: 0 });
	});

	it('converts positions and fractions across section boundaries', () => {
		const halfway = positionFromFraction(document, 0.5);

		expect(halfway).toEqual({ sectionId: 'section-1', blockIndex: 1, textOffset: 1 });
		expect(progressFraction(document, halfway)).toBe(0.5);
		expect(positionFromFraction(document, -1)).toEqual({
			sectionId: 'section-1',
			blockIndex: 0,
			textOffset: 0
		});
		expect(positionFromFraction(document, 2)).toEqual({
			sectionId: 'section-2',
			blockIndex: 0,
			textOffset: 4
		});
	});

	it('rejects documents without readable blocks', () => {
		const empty = { ...document, sections: [] };

		expect(() => clampPosition(empty, { sectionId: '', blockIndex: 0, textOffset: 0 })).toThrow(
			'The document has no readable blocks.'
		);
		expect(() => positionFromFraction(empty, 0.5)).toThrow('The document has no readable blocks.');
	});
});
