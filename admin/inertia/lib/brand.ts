/**
 * Product branding, kept in one place so the name can be changed without hunting
 * through every page. VITE_APP_NAME (build-time env) overrides the default name.
 */
export const BRAND = {
  name: (import.meta.env.VITE_APP_NAME as string | undefined) || 'AI Appliance',
  tagline: 'Your private, offline AI workspace',
  logo: '/brand/logo-mark.svg',
}
