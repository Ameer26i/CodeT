import type { LangId } from './languages';

export const SAMPLES: Record<LangId, string> = {
  python: `def factorial(n):
    return 1 if n <= 1 else n * factorial(n - 1)

print(factorial(5))
`,
  cpp: `#include <iostream>

int factorial(int n) {
    return n <= 1 ? 1 : n * factorial(n - 1);
}

int main() {
    std::cout << factorial(5) << std::endl;
    return 0;
}
`,
  javascript: `function factorial(n) {
  return n <= 1 ? 1 : n * factorial(n - 1);
}

console.log(factorial(5));
`,
  java: `public class Main {
    static int factorial(int n) {
        return n <= 1 ? 1 : n * factorial(n - 1);
    }

    public static void main(String[] args) {
        System.out.println(factorial(5));
    }
}
`,
  c: `#include <stdio.h>

int factorial(int n) {
    return n <= 1 ? 1 : n * factorial(n - 1);
}

int main(void) {
    printf("%d\\n", factorial(5));
    return 0;
}
`,
  csharp: `using System;

class Program {
    static int Factorial(int n) => n <= 1 ? 1 : n * Factorial(n - 1);

    static void Main() {
        Console.WriteLine(Factorial(5));
    }
}
`,
  typescript: `function factorial(n: number): number {
  return n <= 1 ? 1 : n * factorial(n - 1);
}

console.log(factorial(5));
`,
  html: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Welcome</title>
  </head>
  <body>
    <main>
      <h1>Hello, world!</h1>
      <p>This page is written in HTML.</p>
    </main>
  </body>
</html>
`,
  php: `<?php
function factorial(int $n): int {
    return $n <= 1 ? 1 : $n * factorial($n - 1);
}

echo factorial(5);
`,
  go: `package main

import "fmt"

func factorial(n int) int {
	if n <= 1 {
		return 1
	}
	return n * factorial(n-1)
}

func main() {
	fmt.Println(factorial(5))
}
`,
  rust: `fn factorial(n: u64) -> u64 {
    if n <= 1 { 1 } else { n * factorial(n - 1) }
}

fn main() {
    println!("{}", factorial(5));
}
`,
  kotlin: `fun factorial(n: Int): Int = if (n <= 1) 1 else n * factorial(n - 1)

fun main() {
    println(factorial(5))
}
`,
  swift: `func factorial(_ n: Int) -> Int {
    return n <= 1 ? 1 : n * factorial(n - 1)
}

print(factorial(5))
`,
};
