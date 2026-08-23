import { marked, type Token, type Tokens } from 'marked';
import type { ReadingBlock, ReadingDocument, ReadingSection } from '../domain/document';
import { normalizeSourceText, normalizeSpokenText } from './normalize';
import type { DocumentImportOptions } from './types';

export type MarkdownImportOptions = DocumentImportOptions;

function withoutFrontMatter(content: string): string {
	const lines = content.split('\n');
	if (lines[0]?.trim() !== '---') return content;

	const closingIndex = lines.findIndex(
		(line, index) => index > 0 && (line.trim() === '---' || line.trim() === '...')
	);
	return closingIndex < 0 ? content : lines.slice(closingIndex + 1).join('\n');
}

function inlineText(tokens: Token[]): string {
	const text = tokens
		.map((token): string => {
			switch (token.type) {
				case 'text': {
					const textToken = token as Tokens.Text;
					return textToken.tokens ? inlineText(textToken.tokens) : textToken.text;
				}
				case 'escape':
					return (token as Tokens.Escape).text;
				case 'codespan':
					return (token as Tokens.Codespan).text;
				case 'strong':
					return inlineText((token as Tokens.Strong).tokens);
				case 'em':
					return inlineText((token as Tokens.Em).tokens);
				case 'del':
					return inlineText((token as Tokens.Del).tokens);
				case 'link': {
					const link = token as Tokens.Link;
					const label = inlineText(link.tokens);
					return /^(?:https?:\/\/|www\.)\S+$/iu.test(label) || label === link.href ? '' : label;
				}
				case 'br':
					return ' ';
				case 'image':
				case 'html':
				case 'checkbox':
					return '';
				default: {
					const children = (token as { tokens?: Token[] }).tokens;
					return children ? inlineText(children) : '';
				}
			}
		})
		.join('');

	return normalizeSpokenText(text);
}

function blockText(tokens: Token[]): string {
	return normalizeSpokenText(
		tokens
			.map((token): string => {
				switch (token.type) {
					case 'paragraph':
						return inlineText((token as Tokens.Paragraph).tokens);
					case 'heading':
						return inlineText((token as Tokens.Heading).tokens);
					case 'text': {
						const textToken = token as Tokens.Text;
						return textToken.tokens ? inlineText(textToken.tokens) : textToken.text;
					}
					case 'blockquote':
						return blockText((token as Tokens.Blockquote).tokens);
					case 'list':
						return (token as Tokens.List).items
							.map((item: Tokens.ListItem) => blockText(item.tokens))
							.join(' ');
					default:
						return '';
				}
			})
			.join(' ')
	);
}

function tableRows(token: Tokens.Table): string[] {
	return [token.header, ...token.rows]
		.map((row) => normalizeSpokenText(row.map((cell) => inlineText(cell.tokens)).join('. ')))
		.filter((row) => row.length > 0);
}

export function importMarkdown(options: MarkdownImportOptions): ReadingDocument {
	const source = withoutFrontMatter(normalizeSourceText(options.content));
	const tokens = marked.lexer(source, { gfm: true });
	const sections: ReadingSection[] = [];
	let currentSection: ReadingSection | undefined;

	const ensureSection = (): ReadingSection => {
		if (!currentSection) {
			currentSection = { id: `section-${sections.length + 1}`, blocks: [] };
			sections.push(currentSection);
		}
		return currentSection;
	};

	const addBlock = (block: ReadingBlock): void => {
		if (block.text) ensureSection().blocks.push(block);
	};

	for (const token of tokens) {
		switch (token.type) {
			case 'heading': {
				const heading = token as Tokens.Heading;
				const text = inlineText(heading.tokens);
				if (!text) break;

				if (heading.depth <= 2) {
					currentSection = {
						id: `section-${sections.length + 1}`,
						title: text,
						blocks: []
					};
					sections.push(currentSection);
				}
				addBlock({ type: 'heading', text });
				break;
			}
			case 'paragraph': {
				const text = inlineText((token as Tokens.Paragraph).tokens);
				if (text) addBlock({ type: 'paragraph', text });
				break;
			}
			case 'blockquote': {
				const text = blockText((token as Tokens.Blockquote).tokens);
				if (text) addBlock({ type: 'quote', text });
				break;
			}
			case 'list':
				for (const item of (token as Tokens.List).items) {
					const text = blockText(item.tokens);
					if (text) addBlock({ type: 'paragraph', text });
				}
				break;
			case 'table':
				for (const text of tableRows(token as Tokens.Table)) {
					addBlock({ type: 'paragraph', text });
				}
				break;
		}
	}

	const readableSections = sections.filter((section) => section.blocks.length > 0);
	if (readableSections.length === 0) {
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
		sections: readableSections.map((section, index) => ({
			...section,
			id: `section-${index + 1}`
		}))
	};
}
