import { z } from 'zod';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const httpsUrl = z.string().url().refine(value => value.startsWith('https://'), 'Use an HTTPS URL.');
const slug = z.string().regex(/^[a-z0-9_-]{1,40}$/);

export const SettingsSchema = z.object({
  brand: z.object({
    name: z.string().trim().min(1).max(60),
    tagline: z.string().max(120),
    welcome: z.string().max(160),
    logoUrl: httpsUrl.nullable()
  }),
  theme: z.object({
    primary: hex,
    secondary: hex,
    accent: hex,
    mode: z.enum(['light', 'dark', 'auto']),
    allowSwitch: z.boolean()
  }),
  navigation: z.array(z.object({
    id: slug,
    label: z.string().trim().min(1).max(40),
    visible: z.boolean()
  })).max(30),
  social: z.array(z.object({
    id: slug,
    url: z.union([z.literal(''), httpsUrl]),
    visible: z.boolean()
  })).max(12),
  footerText: z.string().max(240)
});

export type SiteSettings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: SiteSettings = {
  brand: {
    name: 'My Website',
    tagline: 'A clear home for your ideas.',
    welcome: 'Welcome to our website.',
    logoUrl: null
  },
  theme: {
    primary: '#102A71',
    secondary: '#001840',
    accent: '#FF6444',
    mode: 'auto',
    allowSwitch: true
  },
  navigation: [
    { id: 'home', label: 'Home', visible: true },
    { id: 'about', label: 'About', visible: true },
    { id: 'services', label: 'Services', visible: true },
    { id: 'contact', label: 'Contact', visible: true }
  ],
  social: [
    { id: 'facebook', url: '', visible: false },
    { id: 'instagram', url: '', visible: false },
    { id: 'linkedin', url: '', visible: false }
  ],
  footerText: '© All rights reserved.'
};
