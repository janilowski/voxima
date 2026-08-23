import { describe, expect, it } from 'vitest';
import { importMarkdown } from './markdown';

describe('importMarkdown', () => {
	it('extracts readable structure without carrying source markup or URLs', () => {
		const document = importMarkdown({
			content: `---
author: Ignored source metadata
---
# First chapter

A **bold** [label](https://example.com) &amp; <em>inline HTML text</em>.

https://example.com/raw

> A quoted *thought*.

- First item
- Second \`item\`

\`\`\`ts
dangerousCall()
\`\`\`

<script>alert('not content')</script>

## Second chapter

The end.`,
			title: 'Markdown book',
			author: 'Actual author',
			id: 'markdown-1',
			source: { kind: 'file', format: 'markdown', fileName: 'book.md' }
		});

		expect(document.title).toBe('Markdown book');
		expect(document.author).toBe('Actual author');
		expect(document.sections).toEqual([
			{
				id: 'section-1',
				title: 'First chapter',
				blocks: [
					{ type: 'heading', text: 'First chapter' },
					{ type: 'paragraph', text: 'A bold label & inline HTML text.' },
					{ type: 'quote', text: 'A quoted thought.' },
					{ type: 'paragraph', text: 'First item' },
					{ type: 'paragraph', text: 'Second item' }
				]
			},
			{
				id: 'section-2',
				title: 'Second chapter',
				blocks: [
					{ type: 'heading', text: 'Second chapter' },
					{ type: 'paragraph', text: 'The end.' }
				]
			}
		]);
	});

	it('rejects Markdown containing only ignored content', () => {
		expect(() =>
			importMarkdown({
				content: '```js\nconsole.log("ignored")\n```\n\n<script>ignored()</script>',
				title: 'Empty'
			})
		).toThrow('Cannot import an empty document.');
	});
});
