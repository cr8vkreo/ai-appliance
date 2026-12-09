/**
 * Chat models offered by first-run setup and shown as "Recommended" in
 * Settings → AI Assistant. All are instruction-tuned (chat) variants that run
 * well on business hardware; sizes are the Ollama download sizes.
 *
 * minMemoryGb: system memory needed to run it without a graphics card.
 * minVramGb:   graphics card memory needed to run it fully on the card.
 */
export type ApplianceModel = {
  model: string
  family: string
  title: string
  sizeGb: number
  minMemoryGb: number
  minVramGb: number
  speed: 'Fastest' | 'Fast' | 'Moderate'
  quality: 'Good' | 'Better' | 'Best'
  description: string
  /** Longest conversation plus documents the model can take in at once. */
  context: string
  input: 'Text' | 'Text, Image'
}

/** Shown as the family description in Settings → AI Assistant. */
export const APPLIANCE_MODEL_FAMILIES: Record<string, string> = {
  'llama3.2': "Meta's small Llama models: quick answers on modest hardware.",
  'qwen2.5': "Alibaba's Qwen models: strong with documents, data and many languages.",
  'llama3.1': "Meta's Llama 3.1: a well-rounded general assistant.",
  'gemma3': "Google's Gemma 3: careful, detailed answers; can also read pictures.",
}

export const APPLIANCE_MODELS: ApplianceModel[] = [
  {
    model: 'llama3.2:3b',
    family: 'llama3.2',
    title: 'Llama 3.2 (3B)',
    sizeGb: 2.0,
    minMemoryGb: 8,
    minVramGb: 4,
    speed: 'Fastest',
    quality: 'Good',
    description: 'Small and quick. Good for everyday questions, short drafts and summaries.',
    context: '128K',
    input: 'Text',
  },
  {
    model: 'qwen2.5:7b',
    family: 'qwen2.5',
    title: 'Qwen 2.5 (7B)',
    sizeGb: 4.7,
    minMemoryGb: 16,
    minVramGb: 6,
    speed: 'Fast',
    quality: 'Better',
    description: 'Strong at answering from documents and at languages other than English.',
    context: '32K',
    input: 'Text',
  },
  {
    model: 'llama3.1:8b',
    family: 'llama3.1',
    title: 'Llama 3.1 (8B)',
    sizeGb: 4.9,
    minMemoryGb: 16,
    minVramGb: 6,
    speed: 'Fast',
    quality: 'Better',
    description: 'Well-rounded for writing, explaining and general business questions.',
    context: '128K',
    input: 'Text',
  },
  {
    model: 'gemma3:12b',
    family: 'gemma3',
    title: 'Gemma 3 (12B)',
    sizeGb: 8.1,
    minMemoryGb: 32,
    minVramGb: 10,
    speed: 'Moderate',
    quality: 'Best',
    description: 'More careful, detailed answers. Best with a graphics card.',
    context: '128K',
    input: 'Text, Image',
  },
  {
    model: 'qwen2.5:14b',
    family: 'qwen2.5',
    title: 'Qwen 2.5 (14B)',
    sizeGb: 9.0,
    minMemoryGb: 32,
    minVramGb: 12,
    speed: 'Moderate',
    quality: 'Best',
    description: 'The most capable option here for long documents. Needs a graphics card.',
    context: '32K',
    input: 'Text',
  },
]
