import detector from '@vscode/vscode-languagedetection';

const { ModelOperations } = detector;
const model = new ModelOperations();
const modelLanguageIds = new Map([
  ['asm', 'assembly'],
  ['assembly', 'assembly'],
  ['c', 'c'],
  ['cpp', 'cpp'],
  ['cs', 'csharp'],
  ['csharp', 'csharp'],
  ['py', 'python'],
  ['python', 'python'],
  ['html', 'html'],
  ['js', 'javascript'],
  ['javascript', 'javascript'],
  ['java', 'java'],
  ['ts', 'typescript'],
  ['typescript', 'typescript'],
  ['php', 'php'],
  ['go', 'go'],
  ['rs', 'rust'],
  ['rust', 'rust'],
  ['kt', 'kotlin'],
  ['kotlin', 'kotlin'],
  ['swift', 'swift'],
  ['rb', 'ruby'],
  ['ruby', 'ruby'],
  ['dart', 'dart'],
  ['sql', 'sql'],
  ['r', 'r'],
  ['lua', 'lua'],
  ['scala', 'scala'],
  ['pl', 'perl'],
  ['pm', 'perl'],
  ['perl', 'perl'],
  ['sh', 'bash'],
  ['bash', 'bash'],
  ['ps1', 'powershell'],
  ['powershell', 'powershell'],
  ['matlab', 'matlab'],
  ['hs', 'haskell'],
  ['haskell', 'haskell'],
  ['ex', 'elixir'],
  ['elixir', 'elixir'],
  ['jl', 'julia'],
  ['julia', 'julia'],
  ['objc', 'objectivec'],
  ['objectivec', 'objectivec'],
  ['mm', 'objectivec'],
]);

const minConfidence = 0.2;
const minConfidenceGap = 0.08;

export async function detectLanguage(code) {
  const [best, second] = [...await model.runModel(code)].sort(
    (a, b) => b.confidence - a.confidence,
  );
  if (
    !best ||
    best.confidence < minConfidence ||
    best.confidence - (second?.confidence ?? 0) < minConfidenceGap
  ) {
    return null;
  }
  return modelLanguageIds.get(best.languageId) ?? null;
}
