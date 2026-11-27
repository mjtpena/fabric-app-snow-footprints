/**
 * App configuration (JSX-free: tools/seed-fabric.mjs loads this in Node).
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  { sub: 'demo-admin', name: 'Hannah Brooks', email: 'hannah.brooks@northline.example', isAdmin: true, role: 'Retail Ops Lead' },
  { sub: 'demo-planner', name: 'Maya Lin', email: 'maya.lin@northline.example', isAdmin: false, role: 'Store Planner' },
];

export const config: AppConfig<Schema> = {
  appId: 'snow-footprints',
  title: 'Snow Footprints',
  tagline: 'Weather-Adjusted Footfall',
  accent: 'magenta',
  // Paired winter bootprints (24x24)
  logoPaths: [
    'M7 4.5c1.8 0 3 1.4 3 3.4 0 1.8-.8 3.6-2.4 3.6S5 9.7 5 7.9c0-2 .9-3.4 2-3.4Z',
    'M6.2 13.5h2.6c.4 1.4-.1 2.7-1.3 2.7s-1.7-1.3-1.3-2.7Z',
    'M16.5 7.5c1.8 0 2.5 1.4 2.5 3.4 0 1.8-.9 3.6-2.5 3.6s-2.5-1.8-2.5-3.6c0-2 .7-3.4 2.5-3.4Z',
    'M15.2 16.5h2.6c.4 1.4-.1 2.7-1.3 2.7s-1.7-1.3-1.3-2.7Z',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'High Street', end: true },
    { to: '/doormat', label: 'Doormat' },
    { to: '/weather', label: 'Weather Desk' },
    { to: '/trail', label: 'Trail' },
    { to: '/roster', label: 'Roster Nudge' },
    { to: '/thaw', label: 'Thaw Report' },
    { to: '/about', label: 'About' },
  ],
};
