# Code Translator (frontend foundation)
`npm install` · `npm run dev` · `npm run typecheck` · `npm run build`

All AI actions go through `src/services/codeService.ts`. Today it returns labeled static demo samples.
For the next phase, implement `CodeService.run` against the real backend and export it as `codeService`.
Monaco loads from a CDN by default, so the browser needs internet access.
