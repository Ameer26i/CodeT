import { Braces, House, Info, Sparkles, type LucideIcon } from 'lucide-react';
import type { Key } from '../i18n';
import type { Route } from '../router';

export interface NavItem { route: Route; key: Key; icon: LucideIcon; desc?: Key }

export const NAV: NavItem[] = [
  { route: 'code', key: 'nav.code', icon: Braces, desc: 'ed.desc' },
  { route: 'home', key: 'nav.home', icon: House },
  { route: 'generator', key: 'nav.generator', icon: Sparkles, desc: 'gn.desc' },
  { route: 'about', key: 'nav.about', icon: Info },
];
