import type { InferenceProvider } from "./types";
import { wrapCleanupTranscript } from "../../../config/prompts";
import { errorFromIpcResult } from "../../../helpers/ipcErrorFields";

export const codexProvider: InferenceProvider = {
  id: "codex",
  async call({ text, model, config, agentName, ctx }) {
    if (
      config.inferenceScope !== "dictationCleanup" &&
      config.inferenceScope !== "dictationTranslation"
    ) {
      throw new Error("Codex is available for dictation cleanup and translation only.");
    }
    const result = await window.electronAPI.processCodexDictation(
      config.systemPrompt ? text : wrapCleanupTranscript(text),
      config.systemPrompt || ctx.getSystemPrompt(agentName, config),
      model
    );
    if (!result.success) throw errorFromIpcResult(result);
    return result.text;
  },
};
