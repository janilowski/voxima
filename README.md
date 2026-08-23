# Voxima

Voxima is a local-first, long-form text-to-speech reader built with SvelteKit 5 and Tauri 2.
This repository currently contains a browser-capable MVP foundation: import text, keep a local
library, resume by text position, split documents into natural speech chunks, and exercise a
persistent audio queue with an offline mock provider.

The mock provider produces short deterministic WAV tones. It is intentionally not presented as a
usable voice; its job is to make caching, cancellation, one-chunk look-ahead, resume, and playback
speed testable before a real provider contract is added.

## Current capabilities

- Paste text or import DRM-free `.txt` and `.md` files.
- Normalize every source into provider-independent sections and semantic blocks.
- Strip Markdown code, raw HTML, front matter, markup, and unnecessary bare URLs before speech.
- Split normalized content at sentence and paragraph boundaries with stable text locators.
- Persist documents, library summaries, reading progress, and generated audio in IndexedDB.
- Reuse audio using a SHA-256 key over text, provider, model, voice, language, format, and settings.
- Generate only the current chunk and one look-ahead chunk.
- Resume from canonical document text position, independently of cached audio.
- Read and navigate sections, scrub document progress, skip, and change local playback speed.
- Clear generated audio for one document or the whole library.
- Run as a normal browser app or inside the minimal Tauri shell.

EPUB, Speechify Simba, hosted Kokoro, secure BYOK storage, native filesystem storage, background
Android playback, and Sherpa-ONNX are not implemented yet.

## Development

Install dependencies:

```sh
bun install
```

Run in a browser:

```sh
bun run dev
```

Run the desktop Tauri shell:

```sh
bun run tauri:dev
```

Build the static web application or Tauri application:

```sh
bun run build
bun run tauri:build
```

Run validation:

```sh
bun run check
bun run lint
bun run test
```

The browser-backed component tests need Playwright Chromium once per development environment:

```sh
bunx playwright install chromium
```

The Tauri commands require the platform prerequisites from the
[official Tauri guide](https://v2.tauri.app/start/prerequisites/).

## Android

Install Rust, Android Studio, the Android SDK command-line tools, NDK, platform tools, and the four
Android Rust targets described in the Tauri prerequisites. Set `JAVA_HOME`, `ANDROID_HOME`, and
`NDK_HOME`, then initialize and run the native target:

```sh
bun run android:init
bun run android:dev
```

`android:init` is a one-time project generation command. This repository's current execution
environment did not provide an Android SDK/NDK, so the generated Android Studio project could not
be produced during the initial implementation pass.

## Architecture

```text
paste / TXT / Markdown
          ↓
    ReadingDocument
          ↓
     SpeechChunk[]
          ↓
      TtsProvider
          ↓
 SHA-256 audio cache
          ↓
 isolated web audio player
```

Important boundaries:

- `src/lib/domain` — normalized documents and canonical text progress.
- `src/lib/import` — safe TXT and token-based Markdown conversion.
- `src/lib/speech` — deterministic natural-boundary chunk generation.
- `src/lib/tts` — provider contract, cache identity, and mock WAV provider.
- `src/lib/storage` — IndexedDB library, progress, and shared audio cache.
- `src/lib/components/AudioPlayer.svelte` — the only component coupled to `<audio>`.
- `src-tauri` — the intentionally minimal Tauri 2 shell.

IndexedDB is a pragmatic MVP store and remains subject to browser quota/eviction behavior. Large
original books and production audio should move behind a Tauri filesystem-backed implementation
without changing the domain, provider, or player contracts.
