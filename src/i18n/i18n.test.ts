import { describe, expect, it } from 'vitest';
import { ar } from './ar';
import { en } from './en';
import { translateKey } from './index';

const enKeys = Object.keys(en).sort();
const arKeys = Object.keys(ar).sort();

describe('translation dictionaries', () => {
    it('Arabic has every English key', () => {
        expect(enKeys.filter((k) => !(k in ar))).toEqual([]);
    });

    it('English has every Arabic key', () => {
        expect(arKeys.filter((k) => !(k in en))).toEqual([]);
    });

    it('has no empty strings', () => {
        for (const [key, value] of [...Object.entries(en), ...Object.entries(ar)]) {
            expect(value.trim(), key).not.toBe('');
        }
    });

    it('keeps the same {placeholders} in both languages', () => {
        const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
        for (const key of enKeys) {
            expect(
                placeholders(ar[key as keyof typeof ar]),
                key,
            ).toEqual(placeholders(en[key as keyof typeof en]));
        }
    });
});

describe('translateKey', () => {
    it('returns the translation for a known key', () => {
        expect(translateKey('en', 'nav.home')).toBe('Home');
        expect(translateKey('ar', 'nav.home')).toBe('الرئيسية');
    });

    it('returns the key itself when it is unknown', () => {
        expect(translateKey('en', 'does.not.exist')).toBe('does.not.exist');
    });

    it('does not leak inherited object properties', () => {
        expect(translateKey('en', 'constructor')).toBe('constructor');
        expect(translateKey('ar', 'toString')).toBe('toString');
    });
});