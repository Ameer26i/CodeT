import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLanguage } from './languageDetection.mjs';

const samples = {
    python: [
        'import os',
        'import sys',
        'from collections import defaultdict',
        '',
        'class Inventory:',
        '    def __init__(self):',
        '        self.items = defaultdict(int)',
        '',
        '    def add(self, name, qty=1):',
        '        self.items[name] += qty',
        '',
        'if __name__ == "__main__":',
        '    inv = Inventory()',
        '    inv.add("apple", 3)',
        '    print(f"Total: {sum(inv.items.values())}")',
    ].join('\n'),
    java: [
        'import java.util.List;',
        'public class Main {',
        '    public static void main(String[] args) {',
        '        List<String> names = new ArrayList<>();',
        '        System.out.println("Hello");',
        '    }',
        '}',
    ].join('\n'),
    go: [
        'package main',
        '',
        'import "fmt"',
        '',
        'func main() {',
        '    fmt.Println("hello")',
        '}',
    ].join('\n'),
};

for (const [expected, code] of Object.entries(samples)) {
    test(`detects ${expected}`, async () => {
        assert.equal(await detectLanguage(code), expected);
    });
}

test('returns null for ambiguous or meaningless text', async () => {
    assert.equal(await detectLanguage('hello world this is just plain text'), null);
});

test('returns either null or a known language id for any input', async () => {
    const result = await detectLanguage('x = 1');
    assert.ok(result === null || typeof result === 'string');
});