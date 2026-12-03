import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareJava } from './runCode.mjs';

test('renames the class containing main to Main', () => {
    const code = [
        'public class SimpleExample {',
        '    public static void main(String[] args) {',
        '        SimpleExample example = new SimpleExample();',
        '    }',
        '}',
    ].join('\n');

    assert.equal(
        prepareJava(code),
        [
            'public class Main {',
            '    public static void main(String[] args) {',
            '        Main example = new Main();',
            '    }',
            '}',
        ].join('\n'),
    );
});

test('leaves Java source unchanged when main is absent or class is already Main', () => {
    const noMain = 'public class Example {}';
    const mainClass = 'public class Main { public static void main(String[] args) {} }';

    assert.equal(prepareJava(noMain), noMain);
    assert.equal(prepareJava(mainClass), mainClass);
});

test('ignores nested classes declared before main', () => {
    const code = 'public class App { static class Node {} public static void main(String[] a) {} }';
    assert.equal(prepareJava(code), code.replace(/\bApp\b/g, 'Main'));
});
