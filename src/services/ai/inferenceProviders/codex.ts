import type { InferenceProvider } from "./types";
import { wrapCleanupTranscript } from "../../../config/prompts";
import { errorFromIpcResult } from "../../../helpers/ipcErrorFields";

export const codexProvider: InferenceProvider = {
  id: "codex",
  async call({ text, config, agentName, ctx }) {
    if (
      config.inferenceScope !== "dictationCleanup" &&
      config.inferenceScope !== "dictationTranslation"
    ) {
      throw new Error("Codex is available for dictation cleanup and translation only.");
    }
    const result = await window.electronAPI.processCodexDictation(
      config.systemPrompt ? text : wrapCleanupTranscript(text),
      config.systemPrompt || ctx.getSystemPrompt(agentName, config)
    );
    if (!result.success) throw errorFromIpcResult(result);
    return result.text;
  },
};
