import type { DocumentSource } from '../domain/document';

export type DocumentImportOptions = {
	content: string;
	title: string;
	author?: string;
	language?: string;
	id?: string;
	source?: DocumentSource;
};
