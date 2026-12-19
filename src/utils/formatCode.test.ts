import { describe, expect, it } from 'vitest';
import { canFormat, fixUnexpectedIndent } from './formatCode';

describe('canFormat', () => {
    it.each(['javascript', 'typescript', 'html', 'python', 'c', 'cpp', 'objectivec'] as const)(
        'supports %s',
        (lang) => expect(canFormat(lang)).toBe(true),
    );

    it.each(['java', 'ruby', 'go', 'bash'] as const)('does not support %s', (lang) =>
        expect(canFormat(lang)).toBe(false),
    );
});

describe('fixUnexpectedIndent', () => {
    const msg = (start: number, end: number) =>
        `Unexpected indentation at byte range ${start}..${end}`;

    it('returns null when the message is not an indentation error', () => {
        expect(fixUnexpectedIndent('x = 1', 'something else')).toBeNull();
    });

    it('realigns an over-indented line to the previous line', () => {
        const code = 'x = 1\n    y = 2\n';
        const start = code.indexOf('    y');
        expect(fixUnexpectedIndent(code, msg(start, start + 4))).toBe('x = 1\ny = 2\n');
    });

    it('does not touch indentation after a line ending with a colon', () => {
        const code = 'if x:\n        y = 2\n';
        const start = code.indexOf('        y');
        expect(fixUnexpectedIndent(code, msg(start, start + 8))).toBeNull();
    });

    it('computes the line correctly when earlier lines contain Arabic text', () => {
        const code = '# مرحبا\nx = 1\n    y = 2\n';
        const bytes = new TextEncoder().encode(code);
        const start = bytes.length - '    y = 2\n'.length;
        expect(fixUnexpectedIndent(code, msg(start, start + 4))).toBe(
            '# مرحبا\nx = 1\ny = 2\n',
        );
    });
});