import { describe, expect, it } from 'vitest';
import type { ReadingDocument } from '$lib/domain/document';
import type { ReadingProgress } from '$lib/domain/progress';
import { IndexedDbStorage } from './indexed-db';

function testDocument(id: string): ReadingDocument {
	return {
		schemaVersion: 1,
		id,
		title: 'A local document',
		author: 'Test author',
		source: { kind: 'paste' },
		sections: [
			{
				id: `${id}:section:0`,
				blocks: [{ type: 'paragraph', text: 'A paragraph kept in normalized storage.' }]
			}
		]
	};
}

function deleteDatabase(name: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.deleteDatabase(name);
		request.addEventListener('success', () => resolve(), { once: true });
		request.addEventListener('error', () => reject(request.error), { once: true });
	});
}

describe('IndexedDbStorage', () => {
	it('persists a document summary, normalized content, and canonical progress', async () => {
		const databaseName = `voxima-test-${crypto.randomUUID()}`;
		const storage = new IndexedDbStorage(databaseName);
		const document = testDocument('document-one');
		const progress: ReadingProgress = {
			documentId: document.id,
			position: { sectionId: document.sections[0].id, blockIndex: 0, textOffset: 12 },
			updatedAt: '2026-08-20T12:00:00.000Z'
		};

		await storage.saveDocument(document);
		await storage.saveProgress(progress, 0.3);

		await expect(storage.loadDocument(document.id)).resolves.toEqual(document);
		await expect(storage.loadProgress(document.id)).resolves.toEqual(progress);
		const items = await storage.listDocuments();
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			id: document.id,
			title: document.title,
			progress: 0.3,
			sourceLabel: 'Pasted text'
		});

		await storage.close();
		await deleteDatabase(databaseName);
	});

	it('keeps shared cached audio until its final document reference is cleared', async () => {
		const databaseName = `voxima-test-${crypto.randomUUID()}`;
		const storage = new IndexedDbStorage(databaseName);
		const result = {
			bytes: new Uint8Array([82, 73, 70, 70]),
			mediaType: 'audio/wav',
			durationSeconds: 1
		};

		await storage.putAudio('shared-key', 'document-one', result);
		await storage.getAudio('shared-key', 'document-two');
		await storage.clearDocumentAudio('document-one');

		const stillCached = await storage.getAudio('shared-key', 'document-two');
		expect(stillCached?.documentIds).toEqual(['document-two']);
		expect(await storage.getAudioStats()).toMatchObject({ entries: 1, bytes: 4 });

		await storage.clearDocumentAudio('document-two');
		expect(await storage.getAudioStats()).toEqual({ entries: 0, bytes: 0 });

		await storage.close();
		await deleteDatabase(databaseName);
	});
});
