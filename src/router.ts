import { useEffect, useState } from 'react';

export const ROUTES = ['home', 'code', 'generator', 'about'] as const;
export type Route = (typeof ROUTES)[number];

const parse = (): Route => {
  const h = location.hash.replace(/^#\/?/, '');
  if (
    h === 'editor' ||
    h === 'explainer' ||
    h === 'fixer' ||
    h === 'translator'
  ) {
    return 'code';
  }
  return (ROUTES as readonly string[]).includes(h) ? (h as Route) : 'home';
};

export const href = (r: Route) => `#/${r}`;

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
