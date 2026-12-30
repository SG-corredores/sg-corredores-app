// Migración de la API de OpenAI: gpt-4.1-mini deja de estar disponible el 14/01/2027.
// https://developers.openai.com/api/docs/deprecations
export const SG10_DEFAULT_READING_MODEL = "gpt-6-luna";

// Los secretos existentes pueden contener un alias o una versión fechada retirada.
// No cambiar un modelo alternativo expresamente configurado que no está en esta retirada.
const retiredReadingModel = /^(?:gpt-4\.1(?:-mini|-nano)?|gpt-4o(?:-mini)?)(?:-\d{4}-\d{2}-\d{2})?$/i;

export function readingModel(configured?: string): string {
  const name = configured?.trim();
  return !name || retiredReadingModel.test(name) ? SG10_DEFAULT_READING_MODEL : name;
}

// Los modelos alternativos no tienen necesariamente el mismo soporte para "none".
export function readingChatOptions(configured?: string) {
  const model = readingModel(configured);
  return model === SG10_DEFAULT_READING_MODEL
    ? { model, store: false, reasoning_effort: "none" as const }
    : { model, store: false };
}

export function readingResponsesOptions(configured?: string) {
  const model = readingModel(configured);
  return model === SG10_DEFAULT_READING_MODEL
    ? { model, store: false, reasoning: { effort: "none" as const } }
    : { model, store: false };
}
