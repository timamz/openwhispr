import personal from "../../../docs/personal-dictation-settings.json";
import { setResolvedLLMConfig, useSettingsStore } from "../../stores/settingsStore";

// The guest already chose their primary shortcut. Register the Russian shortcut
// first so a conflict doesn't leave a half-applied preset.
export async function applyCodexSetup(): Promise<void | string> {
  const settings = useSettingsStore.getState();
  if (!settings.translationKey) {
    const result = await settings.setTranslationKey(personal.translationKey);
    if (!result.success) return result.message || "Could not register Command + Option.";
  }
  settings.setLocalTranscriptionProvider("whisper");
  settings.setWhisperModel("base");
  settings.setCloudTranscriptionForAllScopes({ useLocalWhisper: true });
  settings.setPreferredLanguage("auto");
  const codex = {
    mode: "providers",
    cloudMode: "byok",
    provider: "codex",
    model: "codex-default",
  } as const;
  setResolvedLLMConfig("dictationCleanup", codex);
  setResolvedLLMConfig("dictationTranslation", codex);
  settings.setCustomPrompt("cleanup", personal["customPrompt.cleanup"]);
  settings.setCustomPrompt("translate", personal["customPrompt.translate"]);
  settings.setUseCleanupModel(true);
  settings.setTranslationCleanupEnabled(false);
  settings.setTranslationSourceLanguage("auto");
  settings.setTranslationTargetLanguage("ru");
  settings.setTranslationTargets(["ru"]);
  settings.setUseDictationTranslation(true);
}
