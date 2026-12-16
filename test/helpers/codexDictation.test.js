const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PassThrough } = require("node:stream");
const { defaultDevicePolicy } = require("../../src/helpers/managedDevicePolicy");
const { productOperationAllowed } = require("../../src/helpers/productPolicy");
const { createRendererServer, installBrowserGlobals } = require("../lib/rendererTestHarness");

function mockCli(t, { status = "Logged in using ChatGPT", stdout, error } = {}) {
  const calls = [];
  const file = require.resolve("../../src/helpers/codexDictation");
  delete require.cache[file];
  t.after(() => {
    delete require.cache[file];
  });
  t.mock.method(fs, "accessSync", () => {});
  t.mock.method(require("node:child_process"), "execFile", (binary, args, options, done) => {
    const stdin = new PassThrough();
    stdin.on("finish", () => {
      const input = stdin.read()?.toString();
      calls.push({ binary, args, options, input });
      if (args[0] === "login") done(null, "", status);
      else done(error, stdout, input);
    });
    return { stdin };
  });
  const { processCodexDictation } = require(file);
  return { calls, processCodexDictation };
}

test("Codex uses ChatGPT auth and stdin, isolated from OW credentials and the current project", async (t) => {
  const { calls, processCodexDictation } = mockCli(t, { stdout: '{"text":"Привет!\\n"}' });
  const text = 'Привет! "quoted" $(echo hello) --profile anything';
  const result = await processCodexDictation(text, "Only clean up.", new AbortController().signal);
  assert.equal(result, "Привет!");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].args, ["login", "status"]);
  const { input, args, options } = calls[1];
  assert.equal(args[0], "exec");
  assert.equal(args.at(-1), "-");
  assert.ok(input.includes(JSON.stringify(text)));
  assert.ok(input.includes("Only clean up."));
  assert.ok(!args.join(" ").includes("Привет"));
  assert.ok(args.includes("--ephemeral"));
  assert.ok(args.includes("--ignore-user-config"));
  assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
  assert.equal(options.shell, undefined);
  assert.equal(options.env.OPENAI_API_KEY, undefined);
  assert.equal(options.env.CODEX_API_KEY, undefined);
  assert.notEqual(options.cwd, process.cwd());
  assert.equal(fs.existsSync(options.cwd), false);
});

for (const status of ["Not logged in", "Logged in using an API key"]) {
  test(`Codex refuses to send text when status is ${status}`, async (t) => {
    const { calls, processCodexDictation } = mockCli(t, { status });
    await assert.rejects(
      processCodexDictation("secret", "cleanup", new AbortController().signal),
      /codex login/
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, undefined);
  });
}

test("malformed output and CLI failures never expose partial text or stderr", async (t) => {
  for (const response of [{ stdout: '{"text":"partial' }, { error: new Error("private") }]) {
    await t.test(response.stdout ? "partial" : "failed", async (t) => {
      const { processCodexDictation } = mockCli(t, response);
      await assert.rejects(
        processCodexDictation("private", "cleanup", new AbortController().signal),
        (err) => /^Codex/.test(err.message) && !/private|partial/.test(err.message)
      );
    });
  }
});

test("local-only policies block Codex as a remote text provider", () => {
  const policy = defaultDevicePolicy();
  policy.llm.allowedModes = ["local"];
  const snapshot = { success: true, managed: true, policy };
  assert.equal(productOperationAllowed(snapshot, "1.12.7", "process-codex-dictation"), false);
  policy.llm.allowedModes = ["providers"];
  policy.llm.allowedByokProviders = ["openai"];
  assert.equal(productOperationAllowed(snapshot, "1.12.7", "process-codex-dictation"), false);
  policy.llm.allowedByokProviders = ["codex"];
  assert.equal(productOperationAllowed(snapshot, "1.12.7", "process-codex-dictation"), true);
});

test("both dictation scopes use Codex without an API key, and preserve separate prompts", async (t) => {
  const ipc = t.mock.fn(async () => ({ success: true, text: "Cleaned." }));
  const getKey = t.mock.fn(() => {
    throw new Error("unexpected key access");
  });
  installBrowserGlobals(t, {
    initialStorage: {
      _llmScopeKeysMigrated: "1",
      cleanupMode: "providers",
      cleanupProvider: "codex",
      cleanupModel: "codex-default",
      useDictationTranslation: "true",
      translationTargetLanguage: "ru",
      translationMode: "providers",
      translationProvider: "codex",
      translationModel: "codex-default",
      noteFormattingMode: "providers",
      noteFormattingProvider: "",
      noteFormattingModel: "",
    },
    window: { electronAPI: { processCodexDictation: ipc, getOpenAIKey: getKey } },
  });
  const vite = await createRendererServer(t, { cachePrefix: "openwhispr-codex-" });
  const service = (await vite.ssrLoadModule("/services/ReasoningService.ts")).default;
  t.after(() => service.destroy());
  const { getSettings, selectResolvedLLMConfig } = await vite.ssrLoadModule(
    "/stores/settingsStore.ts"
  );
  const { resolveDictationTranslationInference } = await vite.ssrLoadModule(
    "/helpers/dictationTranslationInference.js"
  );
  const settings = getSettings();
  assert.equal(await service.isAvailable(), true);
  assert.notEqual(selectResolvedLLMConfig(settings, "noteFormatting").provider, "codex");
  assert.equal(
    await service.processText("uh hello", settings.cleanupModel, null, {
      inferenceScope: "dictationCleanup",
      cleanupPrompt: "Clean in English.",
    }),
    "Cleaned."
  );
  const translation = resolveDictationTranslationInference(settings);
  assert.equal(translation.reachable, true);
  assert.equal(translation.config.provider, "codex");
  await service.processText("hello", translation.model, null, {
    ...translation.config,
    systemPrompt: "Translate to Russian.",
  });
  assert.equal(getKey.mock.callCount(), 0);
  assert.equal(ipc.mock.callCount(), 2);
  assert.match(ipc.mock.calls[0].arguments[0], /<transcript>\nuh hello\n<\/transcript>/);
  assert.match(ipc.mock.calls[0].arguments[1], /Clean in English/);
  assert.deepEqual(ipc.mock.calls[1].arguments, [
    "hello",
    "Translate to Russian.",
    "codex-default",
  ]);
});

test("guest preset keeps the chosen primary shortcut, uses Whisper Base and saves both prompts", async (t) => {
  const updateTranslationHotkey = t.mock.fn(async () => ({ success: true }));
  const { storage } = installBrowserGlobals(t, {
    initialStorage: { dictationKey: "RightOption" },
    window: { electronAPI: { updateTranslationHotkey } },
  });
  const vite = await createRendererServer(t, { cachePrefix: "openwhispr-codex-setup-" });
  const { applyCodexSetup } = await vite.ssrLoadModule("/components/onboarding/codexSetup.ts");
  const { getSettings } = await vite.ssrLoadModule("/stores/settingsStore.ts");
  updateTranslationHotkey.mock.mockImplementationOnce(async () => ({
    success: false,
    message: "Shortcut in use",
  }));
  assert.equal(await applyCodexSetup(), "Shortcut in use");
  assert.notEqual(getSettings().cleanupProvider, "codex");
  assert.equal(await applyCodexSetup(), undefined);
  const settings = getSettings();
  assert.equal(settings.transcriptionMode, "local");
  assert.equal(settings.useLocalWhisper, true);
  assert.equal(settings.localTranscriptionProvider, "whisper");
  assert.equal(settings.whisperModel, "base");
  assert.equal(settings.preferredLanguage, "auto");
  assert.equal(settings.dictationKey, "RightOption");
  assert.equal(settings.translationKey, "Command+Alt");
  assert.equal(settings.useCleanupModel, true);
  assert.equal(settings.translationCleanupEnabled, false);
  assert.equal(settings.translationTargetLanguage, "ru");
  assert.equal(settings.useDictationTranslation, true);
  assert.equal(settings.cleanupProvider, "codex");
  assert.equal(settings.translationProvider, "codex");
  assert.equal(storage.getItem("translationMode"), "providers");
  assert.equal(storage.getItem("cleanupModel"), "codex-default");
  assert.match(storage.getItem("customPrompt.cleanup"), /English/);
  assert.match(storage.getItem("customPrompt.translate"), /русском/);
});

test("the faster Codex option runs GPT-6 Luna with short dictation instructions", async (t) => {
  const { calls, processCodexDictation } = mockCli(t, { stdout: '{"text":"Done."}' });
  const signal = new AbortController().signal;
  assert.equal(
    await processCodexDictation("done", "Only clean up.", signal, "codex-luna"),
    "Done."
  );
  const { args } = calls[1];
  assert.equal(args[args.indexOf("-m") + 1], "gpt-6-luna");
  const instructions = args[args.indexOf("-c", args.indexOf("-m")) + 1];
  assert.match(instructions, /^model_instructions_file="\/.+instructions\.md"$/);
  assert.equal(args.at(-1), "-");

  const plain = mockCli(t, { stdout: '{"text":"Done."}' });
  await plain.processCodexDictation("done", "Only clean up.", signal, "unknown-model");
  assert.equal(plain.calls[1].args.includes("-m"), false);
  assert.equal(plain.calls[1].args.join(" ").includes("model_instructions_file"), false);
});
