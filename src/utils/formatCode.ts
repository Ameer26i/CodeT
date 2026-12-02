import type { Plugin } from 'prettier';
import type { LangId } from '../data/languages';

type Parser = 'babel' | 'typescript' | 'html';

const PARSERS: Partial<Record<LangId, Parser>> = {
  javascript: 'babel',
  typescript: 'typescript',
  html: 'html',
};

export const canFormat = (lang: LangId): boolean => PARSERS[lang] !== undefined;

async function pluginsFor(parser: Parser): Promise<Plugin[]> {
  if (parser === 'babel') {
    const [babel, estree] = await Promise.all([
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ]);
    return [babel, estree];
  }
  if (parser === 'html') {
    const html = await import('prettier/plugins/html');
    return [html];
  }
  const [typescript, estree] = await Promise.all([
    import('prettier/plugins/typescript'),
    import('prettier/plugins/estree'),
  ]);
  return [typescript, estree];
}

export async function formatCode(code: string, lang: LangId): Promise<string> {
  const parser = PARSERS[lang];
  if (!parser) throw new Error(`Prettier does not support ${lang}`);

  const [prettier, plugins] = await Promise.all([
    import('prettier/standalone'),
    pluginsFor(parser),
  ]);
  return prettier.format(code, {
    parser,
    plugins,
    tabWidth: 2,
    singleQuote: true,
  });
}
