# Voxima

Voxima is a local-first, long-form text-to-speech reader built with SvelteKit 5 and Tauri 2.
This repository contains a browser-capable reader foundation and an experimental Android speech
path that runs Kokoro 82M locally with LiteRT. The Android app downloads the model after installation;
the browser build retains deterministic test tones so ordinary web development still works.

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
- Download, resume, SHA-256 verify, and remove about 419 MB of pinned Kokoro artifacts in Android
  private app storage.
- Run Kokoro's predictor, prosody, and vocoder LiteRT graphs on CPU, with English G2P, the
  `af_heart` voice, host DSP, cancellable chunk synthesis, and WAV output.
- Build and run as a normal browser app or inside the Tauri Android shell.

EPUB, additional languages and voices, native filesystem audio caching, background Android
playback, and hardware accelerator tuning are not implemented yet. There is intentionally no ONNX
runtime or cloud TTS provider in the application.

## Development

Install dependencies:

```sh
bun install
```

Run in a browser:

```sh
bun run dev
```

Run the desktop Tauri shell (it uses the browser test provider; Kokoro is Android-only):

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

Install Rust, JDK 21, Android Studio, the Android SDK command-line tools, NDK, platform tools, and
the four Android Rust targets described in the Tauri prerequisites. Set `JAVA_HOME`, `ANDROID_HOME`,
and `NDK_HOME`, then run the native target:

```sh
bun run android:dev
```

`bun run android:init` has already been run and should only be needed if the generated project is
intentionally recreated. A focused debug APK can be built with:

```sh
bun tauri android build -d -t aarch64 --apk --ci
```

On first launch, open Settings and download Kokoro. Downloads are resumable and are activated only
after their pinned size and SHA-256 match. The current experiment is English-only and runs on CPU;
the large vocoder graph can be substantially slower than real time on some phones.

## Architecture

```text
paste / TXT / Markdown
          ↓
    ReadingDocument
          ↓
     SpeechChunk[]
          ↓
      TtsProvider
       ↙       ↘
browser mock   Android Kokoro plugin
                    ↓
       English frontend + LiteRT graphs
                    ↓
             host DSP + WAV
          ↓
 SHA-256 audio cache
          ↓
 isolated web audio player
```

Important boundaries:

- `src/lib/domain` — normalized documents and canonical text progress.
- `src/lib/import` — safe TXT and token-based Markdown conversion.
- `src/lib/speech` — deterministic natural-boundary chunk generation.
- `src/lib/tts` — provider contract, cache identity, browser mock, and native Kokoro bridge.
- `src/lib/storage` — IndexedDB library, progress, and shared audio cache.
- `src/lib/components/AudioPlayer.svelte` — the only component coupled to `<audio>`.
- `src-tauri/plugins` — the Android Tauri plugin, verified model manager, English frontend, LiteRT
  runners, DSP, and WAV encoder.
- `src-tauri/gen/android` — the generated Android target, using Kotlin 2.2 for LiteRT compatibility.

IndexedDB is a pragmatic MVP store and remains subject to browser quota/eviction behavior. Large
original books and production audio should move behind a Tauri filesystem-backed implementation
without changing the domain, provider, or player contracts.
