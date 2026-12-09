import type { ApplianceModel } from '../../constants/appliance_models.js'

export type HardwareProfile = {
  memoryBytes: number
  /** A graphics card the AI can use, or null when it runs on the processor. */
  gpu: { name: string; vramBytes: number | null } | null
}

const GB = 1024 ** 3

/**
 * Whether a model runs acceptably here: fully on the graphics card, or in
 * system memory. Some headroom is reported as "fits"; the rest still works
 * but slowly, so it stays selectable.
 */
export function modelFits(model: ApplianceModel, hw: HardwareProfile): boolean {
  if (hw.gpu?.vramBytes && hw.gpu.vramBytes >= model.minVramGb * GB * 0.95) return true
  // Reported totals are a little under the marketed size (16 GB shows as ~15.6).
  return hw.memoryBytes >= model.minMemoryGb * GB * 0.9
}

/**
 * Picks the model setup suggests. Without a graphics card answer speed is the
 * main limit, so the small model wins unless there is plenty of memory.
 */
export function recommendModel(models: ApplianceModel[], hw: HardwareProfile): string {
  const byName = (name: string) => models.find((m) => m.model === name)?.model
  const vram = hw.gpu ? (hw.gpu.vramBytes ?? 8 * GB) : 0
  const mem = hw.memoryBytes
  let choice: string | undefined
  if (vram >= 10 * GB * 0.95) choice = byName('gemma3:12b')
  else if (vram >= 6 * GB * 0.95) choice = byName('qwen2.5:7b')
  else if (mem >= 32 * GB * 0.9) choice = byName('qwen2.5:7b')
  else choice = byName('llama3.2:3b')
  return choice ?? models[0].model
}

/** The graphics card the AI can use, from system info, or null. */
export function detectUsableGpu(input: {
  hasNvidiaRuntime?: boolean
  hasRocmRuntime?: boolean
  controllers?: Array<{ vendor?: string; model?: string; vram?: number | null }>
}): HardwareProfile['gpu'] {
  const vendor = input.hasNvidiaRuntime ? /nvidia/i : input.hasRocmRuntime ? /amd|ati|radeon/i : null
  if (!vendor) return null
  const card = (input.controllers ?? []).find((c) => vendor.test(`${c.vendor ?? ''} ${c.model ?? ''}`))
  return {
    name: card?.model ?? (input.hasNvidiaRuntime ? 'NVIDIA graphics card' : 'AMD graphics card'),
    // systeminformation reports VRAM in MB.
    vramBytes: card?.vram && card.vram > 0 ? card.vram * 1024 * 1024 : null,
  }
}
