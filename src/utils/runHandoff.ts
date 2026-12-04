import type { LangId } from '../data/languages';

type Handoff = { code: string; lang: LangId };

let pending: Handoff | null = null;

export const setHandoff = (h: Handoff) => {
    pending = h;
};
export const peekHandoff = () => pending;
export const clearHandoff = () => {
    pending = null;
};