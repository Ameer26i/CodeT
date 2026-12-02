import type { Key, Lang } from '../i18n';
import { getLang, type LangId } from '../data/languages';
import { SAMPLES } from '../data/samples';

export type ServiceRequest =
  | { action: 'translate'; code: string; from: LangId; to: LangId }
  | { action: 'explain'; code: string; from: LangId; explainLang: Lang }
  | { action: 'fix'; code: string; from: LangId }
  | { action: 'run'; code: string; from: LangId }
  | { action: 'generate'; prompt: string; to: LangId };

/** Notes and warnings are i18n keys so the UI (or the explanation language) decides the wording. */
export interface ServiceResult { code: string; notes: Key[]; warnings: Key[] }
export interface CodeService { run(req: ServiceRequest): Promise<ServiceResult> }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const labeled = (code: string, id: LangId) => `${code}\n${getLang(id).comment} Demo output: static sample, not a real result.\n`;

/** Demo implementation: returns clearly labeled static samples. It never claims to have processed the input. */
export const demoCodeService: CodeService = {
  async run(req) {
    await wait(900);
    switch (req.action) {
      case 'translate':
        return { code: labeled(SAMPLES[req.to], req.to), notes: ['demo.trNote'], warnings: ['demo.warn'] };
      case 'explain':
        return { code: '', notes: ['demo.exp1', 'demo.exp2'], warnings: [] };
      case 'fix':
        return { code: labeled(SAMPLES[req.from], req.from), notes: ['demo.fixErr'], warnings: ['demo.warn'] };
      case 'run':
        return { code: 'Demo output: static sample, not a real result.', notes: [], warnings: ['demo.warn'] };
      case 'generate':
        return { code: labeled(SAMPLES[req.to], req.to), notes: ['demo.genNote'], warnings: ['demo.warn'] };
    }
  },
};

// Next phase: implement CodeService with a call to the backend and export it here instead.
export const codeService: CodeService = demoCodeService;
