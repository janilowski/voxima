import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Page from './+page.svelte';

describe('Voxima library flow', () => {
	it('imports pasted text, opens the reader, and returns to the persisted library item', async () => {
		await new Promise<void>((resolve, reject) => {
			const request = indexedDB.deleteDatabase('voxima');
			request.addEventListener('success', () => resolve(), { once: true });
			request.addEventListener('error', () => reject(request.error), { once: true });
		});
		render(Page);

		await expect.element(page.getByRole('heading', { name: 'Your library' })).toBeInTheDocument();
		await page.getByRole('button', { name: 'Paste your first text' }).click();
		await page.getByRole('textbox', { name: /Title/ }).fill('A useful long read');
		await page
			.getByRole('textbox', { name: 'Text' })
			.fill('First paragraph for listening.\n\nSecond paragraph for the queue.');
		await page.getByRole('button', { name: 'Add to library' }).click();

		await expect.element(page.getByRole('button', { name: 'Library' })).toBeInTheDocument();
		await expect.element(page.getByText('First paragraph for listening.')).toBeInTheDocument();

		await page.getByRole('button', { name: 'Library' }).click();
		await expect.element(page.getByText('A useful long read')).toBeInTheDocument();
	});
});
