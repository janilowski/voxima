export type DocumentSource =
	{ kind: 'paste' } | { kind: 'file'; format: 'text' | 'markdown'; fileName: string };

export type ReadingBlock =
	| { type: 'heading'; text: string }
	| { type: 'paragraph'; text: string }
	| { type: 'quote'; text: string };

export type ReadingSection = {
	id: string;
	title?: string;
	blocks: ReadingBlock[];
};

/**
 * The normalized, provider-independent representation used throughout Voxima.
 * Source-specific markup must be removed before content reaches this type.
 */
export type ReadingDocument = {
	schemaVersion: 1;
	id: string;
	title: string;
	author?: string;
	language?: string;
	source: DocumentSource;
	sections: ReadingSection[];
};
