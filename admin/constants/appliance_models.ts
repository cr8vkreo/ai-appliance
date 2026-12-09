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
  },
]
