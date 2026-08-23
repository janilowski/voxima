import type { ReadingDocument } from '$lib/domain/document';
import type { ReadingProgress } from '$lib/domain/progress';
import type { TtsResult } from '$lib/tts/provider';
import type {
	AudioCache,
	AudioCacheStats,
	CachedAudio,
	LibraryItem,
	LibraryRepository
} from './library';

const DATABASE_NAME = 'voxima';
const DATABASE_VERSION = 1;

const STORES = {
	library: 'library',
	documents: 'documents',
	progress: 'progress',
	audio: 'audio'
} as const;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.addEventListener('success', () => resolve(request.result), { once: true });
		request.addEventListener('error', () => reject(request.error), { once: true });
	});
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		transaction.addEventListener('complete', () => resolve(), { once: true });
		transaction.addEventListener('abort', () => reject(transaction.error), { once: true });
		transaction.addEventListener('error', () => reject(transaction.error), { once: true });
	});
}

export class IndexedDbStorage implements LibraryRepository, AudioCache {
	#databasePromise: Promise<IDBDatabase> | undefined;

	constructor(private readonly databaseName = DATABASE_NAME) {}

	async listDocuments(): Promise<LibraryItem[]> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.library, 'readonly');
		const items = await requestResult<LibraryItem[]>(
			transaction.objectStore(STORES.library).getAll()
		);
		await transactionDone(transaction);

		return items.sort((left, right) => right.lastOpenedAt.localeCompare(left.lastOpenedAt));
	}

	async loadDocument(id: string): Promise<ReadingDocument | undefined> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.documents, 'readonly');
		const document = await requestResult<ReadingDocument | undefined>(
			transaction.objectStore(STORES.documents).get(id)
		);
		await transactionDone(transaction);
		return document;
	}

	async saveDocument(document: ReadingDocument): Promise<LibraryItem> {
		const database = await this.#database();
		const now = new Date().toISOString();
		const transaction = database.transaction([STORES.library, STORES.documents], 'readwrite');
		const libraryStore = transaction.objectStore(STORES.library);
		const existing = await requestResult<LibraryItem | undefined>(libraryStore.get(document.id));
		const sourceLabel =
			document.source.kind === 'paste'
				? 'Pasted text'
				: document.source.format === 'markdown'
					? 'Markdown'
					: 'Plain text';
		const item: LibraryItem = {
			id: document.id,
			title: document.title,
			author: document.author,
			sourceLabel,
			addedAt: existing?.addedAt ?? now,
			lastOpenedAt: now,
			progress: existing?.progress ?? 0,
			sectionCount: document.sections.length,
			characterCount: document.sections.reduce(
				(total, section) =>
					total +
					section.blocks.reduce((sectionTotal, block) => sectionTotal + block.text.length, 0),
				0
			)
		};

		libraryStore.put(item);
		transaction.objectStore(STORES.documents).put(document);
		await transactionDone(transaction);
		return item;
	}

	async deleteDocument(id: string): Promise<void> {
		const database = await this.#database();
		const transaction = database.transaction(
			[STORES.library, STORES.documents, STORES.progress, STORES.audio],
			'readwrite'
		);

		transaction.objectStore(STORES.library).delete(id);
		transaction.objectStore(STORES.documents).delete(id);
		transaction.objectStore(STORES.progress).delete(id);

		const audioStore = transaction.objectStore(STORES.audio);
		const cursorRequest = audioStore.index('documentIds').openCursor(IDBKeyRange.only(id));
		await new Promise<void>((resolve, reject) => {
			cursorRequest.addEventListener('error', () => reject(cursorRequest.error), { once: true });
			cursorRequest.addEventListener('success', () => {
				const cursor = cursorRequest.result;
				if (!cursor) {
					resolve();
					return;
				}

				const entry = cursor.value as CachedAudio;
				entry.documentIds = entry.documentIds.filter((documentId) => documentId !== id);
				if (entry.documentIds.length === 0) {
					cursor.delete();
				} else {
					cursor.update(entry);
				}
				cursor.continue();
			});
		});

		await transactionDone(transaction);
	}

	async loadProgress(documentId: string): Promise<ReadingProgress | undefined> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.progress, 'readonly');
		const progress = await requestResult<ReadingProgress | undefined>(
			transaction.objectStore(STORES.progress).get(documentId)
		);
		await transactionDone(transaction);
		return progress;
	}

	async saveProgress(progress: ReadingProgress, fraction: number): Promise<void> {
		const database = await this.#database();
		const transaction = database.transaction([STORES.progress, STORES.library], 'readwrite');
		transaction.objectStore(STORES.progress).put(progress);

		const libraryStore = transaction.objectStore(STORES.library);
		const item = await requestResult<LibraryItem | undefined>(
			libraryStore.get(progress.documentId)
		);
		if (item) {
			item.progress = Math.max(0, Math.min(1, fraction));
			item.lastOpenedAt = progress.updatedAt;
			libraryStore.put(item);
		}

		await transactionDone(transaction);
	}

	async getAudio(key: string, documentId: string): Promise<CachedAudio | undefined> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.audio, 'readwrite');
		const store = transaction.objectStore(STORES.audio);
		const entry = await requestResult<CachedAudio | undefined>(store.get(key));

		if (entry) {
			if (!entry.documentIds.includes(documentId)) {
				entry.documentIds.push(documentId);
			}
			entry.lastAccessedAt = new Date().toISOString();
			store.put(entry);
		}

		await transactionDone(transaction);
		return entry;
	}

	async putAudio(key: string, documentId: string, result: TtsResult): Promise<CachedAudio> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.audio, 'readwrite');
		const store = transaction.objectStore(STORES.audio);
		const existing = await requestResult<CachedAudio | undefined>(store.get(key));
		const now = new Date().toISOString();
		const entry: CachedAudio = existing ?? {
			key,
			documentIds: [],
			blob: new Blob([result.bytes], { type: result.mediaType }),
			mediaType: result.mediaType,
			durationSeconds: result.durationSeconds,
			createdAt: now,
			lastAccessedAt: now
		};

		if (!entry.documentIds.includes(documentId)) {
			entry.documentIds.push(documentId);
		}
		entry.lastAccessedAt = now;
		store.put(entry);
		await transactionDone(transaction);
		return entry;
	}

	async clearDocumentAudio(documentId: string): Promise<void> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.audio, 'readwrite');
		const request = transaction
			.objectStore(STORES.audio)
			.index('documentIds')
			.openCursor(IDBKeyRange.only(documentId));

		await new Promise<void>((resolve, reject) => {
			request.addEventListener('error', () => reject(request.error), { once: true });
			request.addEventListener('success', () => {
				const cursor = request.result;
				if (!cursor) {
					resolve();
					return;
				}

				const entry = cursor.value as CachedAudio;
				entry.documentIds = entry.documentIds.filter((id) => id !== documentId);
				if (entry.documentIds.length === 0) {
					cursor.delete();
				} else {
					cursor.update(entry);
				}
				cursor.continue();
			});
		});

		await transactionDone(transaction);
	}

	async clearAllAudio(): Promise<void> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.audio, 'readwrite');
		transaction.objectStore(STORES.audio).clear();
		await transactionDone(transaction);
	}

	async getAudioStats(): Promise<AudioCacheStats> {
		const database = await this.#database();
		const transaction = database.transaction(STORES.audio, 'readonly');
		const entries = await requestResult<CachedAudio[]>(
			transaction.objectStore(STORES.audio).getAll()
		);
		await transactionDone(transaction);
		return {
			entries: entries.length,
			bytes: entries.reduce((total, entry) => total + entry.blob.size, 0)
		};
	}

	async close(): Promise<void> {
		if (!this.#databasePromise) return;
		const database = await this.#databasePromise;
		database.close();
		this.#databasePromise = undefined;
	}

	#database(): Promise<IDBDatabase> {
		this.#databasePromise ??= new Promise((resolve, reject) => {
			const request = indexedDB.open(this.databaseName, DATABASE_VERSION);
			request.addEventListener(
				'upgradeneeded',
				() => {
					const database = request.result;
					if (!database.objectStoreNames.contains(STORES.library)) {
						database.createObjectStore(STORES.library, { keyPath: 'id' });
					}
					if (!database.objectStoreNames.contains(STORES.documents)) {
						database.createObjectStore(STORES.documents, { keyPath: 'id' });
					}
					if (!database.objectStoreNames.contains(STORES.progress)) {
						database.createObjectStore(STORES.progress, { keyPath: 'documentId' });
					}
					if (!database.objectStoreNames.contains(STORES.audio)) {
						const audio = database.createObjectStore(STORES.audio, { keyPath: 'key' });
						audio.createIndex('documentIds', 'documentIds', { multiEntry: true });
					}
				},
				{ once: true }
			);
			request.addEventListener('success', () => resolve(request.result), { once: true });
			request.addEventListener('error', () => reject(request.error), { once: true });
			request.addEventListener(
				'blocked',
				() => reject(new Error('Voxima storage is open in another tab. Close it and retry.')),
				{ once: true }
			);
		});

		return this.#databasePromise;
	}
}
