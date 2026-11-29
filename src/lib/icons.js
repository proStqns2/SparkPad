'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Asset map for the icon set in /public/icons.
//
// These are Tango-style pictograms: chunky outlines, saturated fills, a light
// tile behind the mark. Dropped raw into a dark HUD they look like stickers, so
// every use goes through <TangoIcon>, which frames them in the theme's tile,
// controls their size and keeps them optically aligned with the Lucide icons
// used everywhere else.
// ─────────────────────────────────────────────────────────────────────────────

export const ICON_ASSETS = {
  // languages
  cpp: '/icons/text-x-c-plus-plus-src-icon.png',
  csharp: '/icons/text-x-csharp-icon.png',
  c: '/icons/text-x-csrc-icon.png',
  // documents
  readme: '/icons/text-x-readme-icon.png',
  // actions / features
  agents: '/icons/gnome-robots-icon.png',
  preferences: '/icons/preferences-desktop-personal-icon.png',
  speech: '/icons/sound-recorder-icon.png',
  tools: '/icons/Tools-icon.png',
  upload: '/icons/Upload-icon.png',
  device: '/icons/usb-icon.png',
};

/** File-extension → asset. Falls back to `readme` for text documents. */
export const FILE_ICONS = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  md: 'readme',
  markdown: 'readme',
  txt: 'readme',
};

export function iconForFile(name = '') {
  const ext = String(name).split('.').pop()?.toLowerCase() || '';
  return FILE_ICONS[ext] || null;
}

export default ICON_ASSETS;
