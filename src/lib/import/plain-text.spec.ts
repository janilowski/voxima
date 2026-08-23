import { describe, expect, it } from 'vitest';
import { importPlainText } from './plain-text';

describe('importPlainText', () => {
	it('normalizes source text into paragraphs and preserves supplied metadata', () => {
		const document = importPlainText({
			content: '\uFEFFFirst line\r\nwraps here\r\n\r\nSecond\tparagraph',
			title: '  My document  ',
			author: '  Ada  ',
			language: ' en-US ',
			id: 'plain-1',
			source: { kind: 'file', format: 'text', fileName: 'notes.txt' }
		});

		expect(document).toEqual({
			schemaVersion: 1,
			id: 'plain-1',
			title: 'My document',
			author: 'Ada',
			language: 'en-US',
			source: { kind: 'file', format: 'text', fileName: 'notes.txt' },
			sections: [
				{
					id: 'section-1',
					blocks: [
						{ type: 'paragraph', text: 'First line wraps here' },
						{ type: 'paragraph', text: 'Second paragraph' }
					]
				}
			]
		});
	});

	it('rejects content that has no spoken text', () => {
		expect(() => importPlainText({ content: ' \r\n\t ', title: 'Empty' })).toThrow(
			'Cannot import an empty document.'
		);
	});
});
