# English and Russian dictation on macOS

This fork supports local Whisper with ChatGPT Codex or OpenAI live transcription
with an API key. Both setups use separate English and Russian prompts. It tracks upstream OpenWhispr (rebased onto 1.12.7) and runs
as a normal signed macOS app, with a notch-style recording indicator in place of
the floating dictation pill.

| Shortcut         | Output                                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| Right Option     | Cleaned text in English; other input languages are translated to English |
| Command + Option | Cleaned Russian text, preserving English technical terms                 |

Tap and release the shortcut to start dictation. Tap and release it again to stop.
The Command + Option gesture accepts either key order and fires after both keys
are released. Typing another key during the gesture cancels it.

## Build and install the app

Use macOS with Node.js 24 or later, npm, and Xcode Command Line Tools for the Swift
helpers.

```sh
git clone --branch codex/personal-dictation https://github.com/timamz/openwhispr.git
cd openwhispr
npm ci
scripts/personal/build-mac-app.sh
```

The script compiles the native helpers, downloads the bundled assets, builds the
app with `electron-builder.personal.json`, and installs it as
`/Applications/OpenWhispr.app` (bundle id `com.timamz.openwhispr.personal`). Pass
`--no-install` to stop at `~/Library/Caches/OpenWhispr-personal-build/mac-arm64/OpenWhispr.app`
(built outside iCloud Drive, whose Finder metadata breaks code signing). Open it like any other
app; turn on **Launch at login** in its settings if you want it always running.

It signs with the first Apple Development or Developer ID identity in your login
keychain, so Microphone and Accessibility permissions survive rebuilds. Without
one it signs ad hoc and macOS asks again after every rebuild. A personal build
never updates itself: an upstream release would replace the fork. Rebuild to
update.

`npm run dev` still runs the app from source with its separate development
profile.

## Move a development profile into the app

Development runs keep their data in `~/Library/Application Support/OpenWhispr-development`
and their renderer settings under the Vite origin. To start the installed app with
the same settings, prompts, history and API keys, quit every OpenWhispr instance
and run once:

```sh
./node_modules/electron/dist/Electron.app/Contents/MacOS/Electron scripts/personal/migrate-dev-profile.js
```

It copies the profile to `~/Library/Application Support/open-whispr`, the folder
the packaged app reads (Electron names it after `package.json`), renames
`transcriptions-dev.db`, moves the localStorage settings to the packaged app's
`file://` origin, and copies the note search index. The development profile is
left as it was. An existing app profile is only replaced with `--force`, after a
backup. On first launch macOS asks to let OpenWhispr read its keychain item;
choose **Always Allow**.

## Recording island

While you dictate, a black island grows out of the MacBook notch: a pulsing red
dot and the elapsed time on the left, the live microphone waveform on the right.
It shows a spinner while the text is processed, then folds back into the notch.
On a display without a notch it hangs from the top edge of the screen. It appears
on the display under the pointer and never takes focus or clicks.

The floating pill stays hidden, idle or recording, and surfaces only for a toast
or an error. Turn the island off in **Settings / General / Floating Icon /
Dynamic Island while recording** to get the pill back. With **Show transcription
preview** enabled, the live text appears inside the island.

`resources/macos-notch-info.swift` reports each screen's notch size from
`NSScreen.safeAreaInsets` and the auxiliary top areas, so the island matches the
camera housing exactly.

## Dictation with ChatGPT Codex

The macOS build can run both shortcuts without API keys. Whisper Base transcribes
the recording on the Mac. OpenWhispr passes the text and your prompt to the
installed Codex CLI. This uses your ChatGPT plan's Codex allowance and requires
internet access. It does not join an existing coding thread.

1. Run `codex login status`. If necessary, run `codex login` and choose ChatGPT.
   Tested with Codex CLI 0.177.4. The app checks common installation paths,
   including `~/.local/bin/codex` and the CLI in Codex.app.
2. If Whisper Base is already downloaded, choose guest setup, grant the macOS
   permissions, choose **Right Option**, then choose **Use Whisper Base + ChatGPT
   Codex**. This preset appears on unmanaged Macs with a ChatGPT login and
   Whisper Base installed. It uses automatic speech language detection, sets
   both personal prompts, and adds **Command + Option** for Russian if there
   is no translation shortcut yet.
3. For an existing profile or a Mac without the model, select **Local → Whisper
   → Base** in Speech to Text and download it. In the LLM settings, enable
   cleanup and select **Providers → Codex → Codex · ChatGPT**. Repeat for
   dictation translation. Keep the prompts and shortcuts below, use automatic
   source detection, select Russian as the target and turn off cleanup first.
   Use Prompt Studio to check each prompt.

The Codex option covers dictation cleanup and translation. GPT Live Transcribe
still requires its own API key if selected. Each Codex call checks for a ChatGPT
login and runs an ephemeral, read-only session with a 30-second deadline.
The app passes the input on stdin and only accepts a structured text result.
If the CLI fails, dictation follows the normal raw transcript fallback without
retrying through a paid API.

## Configure dictation with an OpenAI API key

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

The installed app uses `~/Library/Application Support/open-whispr`; development
runs use `~/Library/Application Support/OpenWhispr-development`. The renderer
settings and prompt text live in `Local Storage/leveldb`; the app also loads a
`.env` from its data directory.

To restore a profile, quit the app, restore its complete user-data directory from
your backup, and start the app again. On a fresh
profile, choose one of the setups above. Check macOS
permissions again after moving the app.

## Verification

Run the Codex bridge, routing, model selection and keyboard checks with Node 24.

```sh
npm run typecheck
npm run compile:globe
node --import tsx --test test/helpers/codexDictation.test.js \
  test/helpers/macCommandOptionGesture.test.js \
  test/helpers/globeKeyManager.test.js test/helpers/hotkeySlotRollback.test.js \
  test/helpers/hotkeyValidation.test.js test/helpers/dictationStreamingMatrix.test.js \
  test/helpers/meetingTranscriptionRouting.test.js \
  test/helpers/openaiRealtimeStreaming.test.js \
  test/helpers/transcriptionModelMemory.test.js \
  test/helpers/transcriptionRouteModelAgreement.test.js
```

Upstream: [OpenWhispr/openwhispr](https://github.com/OpenWhispr/openwhispr).
The upstream MIT license applies; see [LICENSE](LICENSE).
