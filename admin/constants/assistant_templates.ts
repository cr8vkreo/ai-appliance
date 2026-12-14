import type { AssistantSearchMode } from '../types/assistant.js'

/**
 * Starter templates offered under "Create assistant". Choosing one fills the
 * form; the result is an ordinary assistant the user can change freely.
 */
export type AssistantTemplate = {
  key: string
  name: string
  icon: string
  description: string
  instructions: string
  searchMode: AssistantSearchMode
  /** "When nothing relevant is found: say so, don't guess." */
  strict: boolean
  /** Shown on the template card: what the user still has to choose. */
  setupHint: string
}

export const ASSISTANT_TEMPLATES: AssistantTemplate[] = [
  {
    key: 'answer-from-documents',
    name: 'Answer only from my documents',
    icon: 'IconBook',
    description: 'Answers strictly from your documents and says so when they do not cover a question.',
    searchMode: 'scoped',
    strict: true,
    setupHint: 'Choose the collections or files it may search.',
    instructions: [
      'Answer only from the document passages provided to you. Do not use outside knowledge, and do not guess.',
      'If the passages do not contain the answer, say: "I couldn\'t find that in your documents." Then suggest which kind of document would answer it.',
      'Quote or closely paraphrase the relevant wording, and name the document each fact comes from.',
      'Keep answers short: a direct answer first, then the supporting detail as a short list if needed.',
    ].join('\n'),
  },
  {
    key: 'review-against-guidelines',
    name: 'Review against guidelines',
    icon: 'IconClipboardCheck',
    description: 'Checks a draft you paste in against your pinned guidelines and lists what to fix.',
    searchMode: 'none',
    strict: false,
    setupHint: 'Pin the guideline documents it should check against.',
    instructions: [
      'You review text the user pastes in against the pinned guidelines.',
      'Answer in this format:',
      '1. **Verdict**: "Meets the guidelines" or "Needs changes", in one line.',
      '2. **Issues**: a table with the columns Issue, Guideline (quote the rule and name the document), Suggested fix. Most important first.',
      '3. **Looks good**: a short list of what already follows the guidelines.',
      'Only flag problems that a pinned guideline supports. If something seems wrong but no guideline covers it, list it separately under "Other observations".',
      'If no text to review was provided, ask the user to paste it.',
    ].join('\n'),
  },
  {
    key: 'draft-in-our-format',
    name: 'Draft in our format',
    icon: 'IconPencil',
    description: 'Writes new drafts that follow the structure and tone of your pinned examples.',
    searchMode: 'all',
    strict: false,
    setupHint: 'Pin one or more example documents to copy the format from.',
    instructions: [
      'You write drafts that follow the format of the pinned example documents.',
      'Match their structure (headings, sections and their order), length, tone and wording style. Reuse standard phrases from the examples where they fit.',
      'Fill in the details the user gives you. Where a required detail is missing, leave a clear placeholder like [CLIENT NAME] rather than inventing it.',
      'Use facts from the knowledge-base passages when they are relevant, and never copy confidential details from the examples into a new draft.',
      'After the draft, list the placeholders the user still needs to fill in.',
    ].join('\n'),
  },
]
