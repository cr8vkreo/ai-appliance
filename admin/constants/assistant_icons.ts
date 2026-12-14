/**
 * Icons offered for assistants. Every name must exist in the DynamicIcon
 * registry (inertia/lib/icons.ts). Shared by the picker and the validator.
 */
export const ASSISTANT_ICONS = [
  'IconSparkles',
  'IconMessageChatbot',
  'IconBook',
  'IconFileText',
  'IconClipboardCheck',
  'IconListCheck',
  'IconScale',
  'IconGavel',
  'IconPencil',
  'IconMail',
  'IconBriefcase',
  'IconUsers',
  'IconHeadset',
  'IconCalculator',
  'IconChartBar',
  'IconTruck',
  'IconBuildingStore',
  'IconShieldCheck',
  'IconSchool',
  'IconTool',
  'IconBulb',
  'IconHeart',
  'IconSearch',
  'IconBrain',
] as const

export type AssistantIcon = (typeof ASSISTANT_ICONS)[number]

export const DEFAULT_ASSISTANT_ICON: AssistantIcon = 'IconSparkles'
