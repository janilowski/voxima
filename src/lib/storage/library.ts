import type { ReadingDocument } from '$lib/domain/document';
import type { ReadingProgress } from '$lib/domain/progress';
import type { TtsResult } from '$lib/tts/provider';

export type LibraryItem = {
	id: string;
	title: string;
	author?: string;
	sourceLabel: string;
	addedAt: string;
	lastOpenedAt: string;
	progress: number;
	sectionCount: number;
	characterCount: number;
};

export type CachedAudio = {
	key: string;
	documentIds: string[];
	blob: Blob;
	mediaType: string;
	durationSeconds?: number;
	createdAt: string;
	lastAccessedAt: string;
};

export type AudioCacheStats = {
	entries: number;
	bytes: number;
};

export interface LibraryRepository {
	listDocuments(): Promise<LibraryItem[]>;
	loadDocument(id: string): Promise<ReadingDocument | undefined>;
	saveDocument(document: ReadingDocument): Promise<LibraryItem>;
	deleteDocument(id: string): Promise<void>;
	loadProgress(documentId: string): Promise<ReadingProgress | undefined>;
	saveProgress(progress: ReadingProgress, fraction: number): Promise<void>;
}

export interface AudioCache {
	getAudio(key: string, documentId: string): Promise<CachedAudio | undefined>;
	putAudio(key: string, documentId: string, result: TtsResult): Promise<CachedAudio>;
	clearDocumentAudio(documentId: string): Promise<void>;
	clearAllAudio(): Promise<void>;
	getAudioStats(): Promise<AudioCacheStats>;
}
