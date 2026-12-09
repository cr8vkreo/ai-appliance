/** Shared shapes for the Tutorial Center (server: TutorialService, client: tutorials pages). */
export type TutorialType = 'article' | 'pdf' | 'video' | 'image'

export type TutorialItem = {
  /** Path relative to storage/tutorials, forward slashes. Also its id. */
  path: string
  title: string
  description: string | null
  category: string
  type: TutorialType
  size: number
  updatedAt: string
  order: number
}

export type TutorialUploadResult = {
  message: string
  saved: string[]
  failed: Array<{ file: string; message: string }>
}
