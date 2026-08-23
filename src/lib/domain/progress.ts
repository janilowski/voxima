import type { ReadingDocument, ReadingSection } from './document';

export type TextPosition = {
	sectionId: string;
	blockIndex: number;
	/** UTF-16 code-unit offset in the normalized block text. */
	textOffset: number;
};

export type ReadingProgress = {
	documentId: string;
	position: TextPosition;
	audio?: {
		chunkId: string;
		cacheKey: string;
		offsetSeconds: number;
	};
	updatedAt: string;
};

function findReadableSection(
	document: ReadingDocument,
	requestedSectionId: string
): ReadingSection {
	const requestedIndex = document.sections.findIndex(
		(section) => section.id === requestedSectionId
	);

	if (requestedIndex >= 0 && document.sections[requestedIndex].blocks.length > 0) {
		return document.sections[requestedIndex];
	}

	if (requestedIndex >= 0) {
		for (let index = requestedIndex + 1; index < document.sections.length; index += 1) {
			if (document.sections[index].blocks.length > 0) return document.sections[index];
		}

		for (let index = requestedIndex - 1; index >= 0; index -= 1) {
			if (document.sections[index].blocks.length > 0) return document.sections[index];
		}
	}

	const firstReadableSection = document.sections.find((section) => section.blocks.length > 0);
	if (!firstReadableSection) {
		throw new Error('The document has no readable blocks.');
	}

	return firstReadableSection;
}

export function clampPosition(document: ReadingDocument, position: TextPosition): TextPosition {
	const section = findReadableSection(document, position.sectionId);
	const requestedBlockIndex = Number.isFinite(position.blockIndex)
		? Math.trunc(position.blockIndex)
		: 0;
	const blockIndex = Math.min(Math.max(requestedBlockIndex, 0), section.blocks.length - 1);
	const requestedTextOffset = Number.isFinite(position.textOffset)
		? Math.trunc(position.textOffset)
		: 0;
	const textOffset = Math.min(
		Math.max(requestedTextOffset, 0),
		section.blocks[blockIndex].text.length
	);

	return { sectionId: section.id, blockIndex, textOffset };
}

export function progressFraction(document: ReadingDocument, position: TextPosition): number {
	const clamped = clampPosition(document, position);
	const totalLength = document.sections.reduce(
		(sectionTotal, section) =>
			sectionTotal +
			section.blocks.reduce((blockTotal, block) => blockTotal + block.text.length, 0),
		0
	);
	let completedLength = 0;

	for (const section of document.sections) {
		if (section.id !== clamped.sectionId) {
			completedLength += section.blocks.reduce(
				(blockTotal, block) => blockTotal + block.text.length,
				0
			);
			continue;
		}

		for (let blockIndex = 0; blockIndex < clamped.blockIndex; blockIndex += 1) {
			completedLength += section.blocks[blockIndex].text.length;
		}
		completedLength += clamped.textOffset;
		break;
	}

	return totalLength === 0 ? 0 : completedLength / totalLength;
}

export function positionFromFraction(document: ReadingDocument, fraction: number): TextPosition {
	const readableSections = document.sections.filter((section) => section.blocks.length > 0);
	if (readableSections.length === 0) {
		throw new Error('The document has no readable blocks.');
	}

	const totalLength = readableSections.reduce(
		(sectionTotal, section) =>
			sectionTotal +
			section.blocks.reduce((blockTotal, block) => blockTotal + block.text.length, 0),
		0
	);
	const clampedFraction = Number.isNaN(fraction) ? 0 : Math.min(Math.max(fraction, 0), 1);
	let remaining = Math.floor(totalLength * clampedFraction);

	for (const [sectionIndex, section] of readableSections.entries()) {
		for (const [blockIndex, block] of section.blocks.entries()) {
			const isLastBlock =
				sectionIndex === readableSections.length - 1 && blockIndex === section.blocks.length - 1;
			if (remaining < block.text.length || isLastBlock) {
				return {
					sectionId: section.id,
					blockIndex,
					textOffset: Math.min(remaining, block.text.length)
				};
			}
			remaining -= block.text.length;
		}
	}

	const lastSection = readableSections[readableSections.length - 1];
	const lastBlockIndex = lastSection.blocks.length - 1;
	return {
		sectionId: lastSection.id,
		blockIndex: lastBlockIndex,
		textOffset: lastSection.blocks[lastBlockIndex].text.length
	};
}
