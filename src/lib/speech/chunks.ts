import type { ReadingDocument } from '../domain/document';
import type { TextPosition } from '../domain/progress';

export type SpeechChunk = {
	id: string;
	documentId: string;
	sectionId: string;
	ordinal: number;
	text: string;
	range: {
		start: TextPosition;
		end: TextPosition;
	};
};

export type SpeechChunkOptions = {
	targetCharacters?: number;
	maxCharacters?: number;
	locale?: string;
};

type SpeechUnit = {
	text: string;
	blockIndex: number;
	startOffset: number;
	endOffset: number;
};

type TextSpan = {
	startOffset: number;
	endOffset: number;
};

type NormalizedChunkRange = {
	section: ReadingDocument['sections'][number];
	startBlockIndex: number;
	endBlockIndex: number;
	startOffset: number;
	endOffset: number;
};

function trimmedSpan(text: string, startOffset: number, endOffset: number): TextSpan | undefined {
	let start = startOffset;
	let end = endOffset;

	while (start < end && /\s/u.test(text[start])) start += 1;
	while (end > start && /\s/u.test(text[end - 1])) end -= 1;

	return start === end ? undefined : { startOffset: start, endOffset: end };
}

function fallbackSentenceSpans(text: string): TextSpan[] {
	const spans: TextSpan[] = [];
	const boundary = /[.!?…]+(?:["'”’»)\]]*)?(?=\s|$)/gu;
	let startOffset = 0;
	let match: RegExpExecArray | null;

	while ((match = boundary.exec(text))) {
		const span = trimmedSpan(text, startOffset, match.index + match[0].length);
		if (span) spans.push(span);
		startOffset = match.index + match[0].length;
	}

	const remainder = trimmedSpan(text, startOffset, text.length);
	if (remainder) spans.push(remainder);
	return spans;
}

function sentenceSpans(text: string, locale?: string): TextSpan[] {
	try {
		if (typeof Intl.Segmenter === 'function') {
			const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
			const spans: TextSpan[] = [];

			for (const segment of segmenter.segment(text)) {
				const span = trimmedSpan(text, segment.index, segment.index + segment.segment.length);
				if (span) spans.push(span);
			}
			return spans;
		}
	} catch {
		// Invalid or unavailable locales fall back to deterministic punctuation boundaries.
	}

	return fallbackSentenceSpans(text);
}

function splitSpan(text: string, span: TextSpan, maxCharacters: number): TextSpan[] {
	if (text.slice(span.startOffset, span.endOffset).replace(/\s+/gu, ' ').length <= maxCharacters) {
		return [span];
	}

	const spans: TextSpan[] = [];
	let startOffset = span.startOffset;

	while (startOffset < span.endOffset) {
		while (startOffset < span.endOffset && /\s/u.test(text[startOffset])) startOffset += 1;
		if (startOffset >= span.endOffset) break;

		let endOffset = Math.min(startOffset + maxCharacters, span.endOffset);
		if (
			endOffset < span.endOffset &&
			/[\uDC00-\uDFFF]/u.test(text[endOffset]) &&
			/[\uD800-\uDBFF]/u.test(text[endOffset - 1])
		) {
			endOffset += endOffset - startOffset === 1 ? 1 : -1;
		}

		if (endOffset < span.endOffset) {
			let whitespaceOffset = endOffset;
			while (whitespaceOffset > startOffset && !/\s/u.test(text[whitespaceOffset - 1])) {
				whitespaceOffset -= 1;
			}
			if (whitespaceOffset > startOffset) endOffset = whitespaceOffset - 1;
		}

		if (endOffset <= startOffset) {
			endOffset = Math.min(startOffset + maxCharacters, span.endOffset);
		}

		const trimmed = trimmedSpan(text, startOffset, endOffset);
		if (trimmed) spans.push(trimmed);
		startOffset = endOffset;
	}

	return spans;
}

function compareWithinSection(left: TextPosition, right: TextPosition): number {
	return left.blockIndex === right.blockIndex
		? left.textOffset - right.textOffset
		: left.blockIndex - right.blockIndex;
}

function normalizedChunkRange(document: ReadingDocument, chunk: SpeechChunk): NormalizedChunkRange {
	const section = document.sections.find((candidate) => candidate.id === chunk.sectionId);
	if (!section || section.blocks.length === 0) {
		throw new Error(`Chunk section "${chunk.sectionId}" does not exist in the document.`);
	}

	const startBlockIndex = Math.min(
		Math.max(Math.trunc(chunk.range.start.blockIndex), 0),
		section.blocks.length - 1
	);
	const endBlockIndex = Math.min(
		Math.max(Math.trunc(chunk.range.end.blockIndex), startBlockIndex),
		section.blocks.length - 1
	);
	const startOffset = Math.min(
		Math.max(Math.trunc(chunk.range.start.textOffset), 0),
		section.blocks[startBlockIndex].text.length
	);
	const requestedEndOffset = Math.min(
		Math.max(Math.trunc(chunk.range.end.textOffset), 0),
		section.blocks[endBlockIndex].text.length
	);
	const endOffset =
		endBlockIndex === startBlockIndex
			? Math.max(requestedEndOffset, startOffset)
			: requestedEndOffset;

	return { section, startBlockIndex, endBlockIndex, startOffset, endOffset };
}

export function createSpeechChunks(
	document: ReadingDocument,
	options: SpeechChunkOptions = {}
): SpeechChunk[] {
	const targetCharacters = options.targetCharacters ?? 600;
	const maxCharacters = options.maxCharacters ?? 900;

	if (!Number.isInteger(targetCharacters) || targetCharacters < 1) {
		throw new Error('targetCharacters must be a positive integer.');
	}
	if (!Number.isInteger(maxCharacters) || maxCharacters < 1) {
		throw new Error('maxCharacters must be a positive integer.');
	}
	if (targetCharacters > maxCharacters) {
		throw new Error('targetCharacters cannot exceed maxCharacters.');
	}

	const chunks: SpeechChunk[] = [];

	for (const section of document.sections) {
		const units: SpeechUnit[] = [];

		for (const [blockIndex, block] of section.blocks.entries()) {
			for (const sentenceSpan of sentenceSpans(block.text, options.locale ?? document.language)) {
				for (const span of splitSpan(block.text, sentenceSpan, maxCharacters)) {
					const text = block.text
						.slice(span.startOffset, span.endOffset)
						.replace(/\s+/gu, ' ')
						.trim();
					if (text) {
						units.push({
							text,
							blockIndex,
							startOffset: span.startOffset,
							endOffset: span.endOffset
						});
					}
				}
			}
		}

		let currentUnits: SpeechUnit[] = [];
		let currentText = '';

		const flush = (): void => {
			if (currentUnits.length === 0) return;
			const first = currentUnits[0];
			const last = currentUnits[currentUnits.length - 1];
			const ordinal = chunks.length;

			chunks.push({
				id: `${document.id}:speech:${ordinal}`,
				documentId: document.id,
				sectionId: section.id,
				ordinal,
				text: currentText,
				range: {
					start: {
						sectionId: section.id,
						blockIndex: first.blockIndex,
						textOffset: first.startOffset
					},
					end: {
						sectionId: section.id,
						blockIndex: last.blockIndex,
						textOffset: last.endOffset
					}
				}
			});
			currentUnits = [];
			currentText = '';
		};

		for (const unit of units) {
			const previous = currentUnits[currentUnits.length - 1];
			const separator = previous ? (previous.blockIndex === unit.blockIndex ? ' ' : '\n\n') : '';
			const nextLength = currentText.length + separator.length + unit.text.length;

			if (
				currentUnits.length > 0 &&
				(currentText.length >= targetCharacters || nextLength > maxCharacters)
			) {
				flush();
			}

			const activePrevious = currentUnits[currentUnits.length - 1];
			const activeSeparator = activePrevious
				? activePrevious.blockIndex === unit.blockIndex
					? ' '
					: '\n\n'
				: '';
			currentUnits.push(unit);
			currentText += `${activeSeparator}${unit.text}`;
		}

		flush();
	}

	return chunks;
}

export function findChunkIndex(chunks: SpeechChunk[], position: TextPosition): number {
	if (chunks.length === 0) return -1;

	let lastMatchingSectionIndex = -1;
	for (const [index, chunk] of chunks.entries()) {
		if (chunk.sectionId !== position.sectionId) continue;
		lastMatchingSectionIndex = index;
		if (compareWithinSection(position, chunk.range.end) < 0) return index;
	}

	return lastMatchingSectionIndex >= 0 ? lastMatchingSectionIndex : 0;
}

/**
 * Maps elapsed audio approximately back to normalized text. Exact word timing can
 * replace this interpolation later without changing the persisted locator shape.
 */
export function positionAtChunkFraction(
	document: ReadingDocument,
	chunk: SpeechChunk,
	fraction: number
): TextPosition {
	const { section, startBlockIndex, endBlockIndex, startOffset, endOffset } = normalizedChunkRange(
		document,
		chunk
	);

	let spanLength = 0;
	for (let blockIndex = startBlockIndex; blockIndex <= endBlockIndex; blockIndex += 1) {
		const blockStart = blockIndex === startBlockIndex ? startOffset : 0;
		const blockEnd =
			blockIndex === endBlockIndex ? endOffset : section.blocks[blockIndex].text.length;
		spanLength += Math.max(0, blockEnd - blockStart);
	}

	const clampedFraction = Number.isNaN(fraction) ? 0 : Math.min(Math.max(fraction, 0), 1);
	let remaining = Math.floor(spanLength * clampedFraction);

	for (let blockIndex = startBlockIndex; blockIndex <= endBlockIndex; blockIndex += 1) {
		const blockStart = blockIndex === startBlockIndex ? startOffset : 0;
		const blockEnd =
			blockIndex === endBlockIndex ? endOffset : section.blocks[blockIndex].text.length;
		const blockLength = Math.max(0, blockEnd - blockStart);

		if (remaining < blockLength || blockIndex === endBlockIndex) {
			return {
				sectionId: section.id,
				blockIndex,
				textOffset: Math.min(blockStart + remaining, blockEnd)
			};
		}
		remaining -= blockLength;
	}

	return {
		sectionId: section.id,
		blockIndex: endBlockIndex,
		textOffset: endOffset
	};
}

/** Maps a canonical text locator to an approximate elapsed fraction within a speech chunk. */
export function chunkFractionAtPosition(
	document: ReadingDocument,
	chunk: SpeechChunk,
	position: TextPosition
): number {
	const { section, startBlockIndex, endBlockIndex, startOffset, endOffset } = normalizedChunkRange(
		document,
		chunk
	);
	if (position.sectionId !== section.id) return 0;

	let spanLength = 0;
	let completedLength = 0;

	for (let blockIndex = startBlockIndex; blockIndex <= endBlockIndex; blockIndex += 1) {
		const blockStart = blockIndex === startBlockIndex ? startOffset : 0;
		const blockEnd =
			blockIndex === endBlockIndex ? endOffset : section.blocks[blockIndex].text.length;
		const blockLength = Math.max(0, blockEnd - blockStart);
		spanLength += blockLength;

		if (position.blockIndex > blockIndex) {
			completedLength += blockLength;
		} else if (position.blockIndex === blockIndex) {
			completedLength += Math.min(Math.max(position.textOffset, blockStart), blockEnd) - blockStart;
		}
	}

	return spanLength === 0 ? 0 : completedLength / spanLength;
}
