# English and Russian dictation on macOS

This fork uses OpenAI live transcription and separate cleanup prompts for English
and Russian output. The desktop package version is 1.10.2.

| Shortcut         | Output                                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| Right Option     | Cleaned text in English; other input languages are translated to English |
| Command + Option | Cleaned Russian text, preserving English technical terms                 |

Tap and release the shortcut to start dictation. Tap and release it again to stop.
The Command + Option gesture accepts either key order and fires after both keys
are released. Typing another key during the gesture cancels it.

## Run from source

Use macOS with Node.js 24 or later, npm, and Xcode Command Line Tools for the Swift
keyboard listener.

```sh
git clone --branch codex/personal-dictation https://github.com/timamz/openwhispr.git
cd openwhispr
npm ci
npm run dev
```

The development command runs the renderer and Electron together. Its lifecycle
scripts compile the native helpers and download the supporting assets. Grant
Microphone and Accessibility access to the running app in macOS System Settings.

## Configure dictation

The exact saved prompt texts and setting values are in
[docs/personal-dictation-settings.json](docs/personal-dictation-settings.json).
Its keys are renderer localStorage settings; use it as a reference when entering
settings and prompts in the app.

1. Select **Providers / OpenAI / BYOK** for transcription and enter your own OpenAI
   API key in the app. Select **GPT Live Transcribe** (`gpt-live-transcribe`).
   The saved transcription language is Russian (`ru`).
2. Select **Providers / OpenAI / GPT-6 Luna** (`gpt-6-luna`) for cleanup. Set the
   dictation shortcut to **Right Option**. Paste `customPrompt.cleanup` into the
   cleanup prompt editor.
3. Enable dictation translation and select **Providers / OpenAI / BYOK** with
   `gpt-6-luna`. Set the source language to automatic, the target to Russian, and
   its shortcut to **Command + Option**. Paste `customPrompt.translate` into the
   translation prompt editor.
4. Turn **Run cleanup prompt first** off for that translation shortcut. The
   Russian prompt handles cleanup itself. Keep **Disable thinking** enabled.

The Russian route uses the app's translation slot with a Russian cleanup prompt.
The English and Russian prompts treat questions and commands as dictated text.

## Implementation

- `gpt-live-transcribe` is offered for live dictation. File-based requests resolve
  that selection to `gpt-transcribe`; meeting and upload pickers omit the
  dictation-only model.
- For direct OpenAI `gpt-6-luna` requests, the code sets reasoning effort to `none`
  and `service_tier` to `fast` in both Chat Completions and Responses request
  builders.
- Custom cleanup prompts control the output language. The resolver omits the
  automatically appended input-language instruction for a custom cleanup prompt.
- The native Swift listener reports modifier changes to the JavaScript gesture
  handler, which distinguishes Right Option from Command + Option.

## Saved settings and recovery

Development runs use `~/Library/Application Support/OpenWhispr-development`.
The renderer settings and prompt text live in `Local Storage/leveldb`; the app
also loads a `.env` from that development data directory. Production-channel
builds use their own Electron user-data directory.

To restore an existing development profile, quit the app, restore its complete
user-data directory from your backup, and start it from the fork. On a fresh
profile, enter your API key in the app and apply the settings above. Check macOS
permissions again after moving the app or Electron installation.

## Verification

The affected routing, model selection, and keyboard tests pass: 140 tests.
TypeScript checking and the macOS Globe-listener build command also pass.

```sh
npm run typecheck
npm run compile:globe
node --import tsx --test test/helpers/macCommandOptionGesture.test.js \
  test/helpers/globeKeyManager.test.js test/helpers/hotkeySlotRollback.test.js \
  test/helpers/hotkeyValidation.test.js test/helpers/dictationStreamingMatrix.test.js \
  test/helpers/meetingTranscriptionRouting.test.js \
  test/helpers/openaiRealtimeStreaming.test.js \
  test/helpers/transcriptionModelMemory.test.js \
  test/helpers/transcriptionRouteModelAgreement.test.js
```

Upstream: [OpenWhispr/openwhispr](https://github.com/OpenWhispr/openwhispr).
The upstream MIT license applies; see [LICENSE](LICENSE).
