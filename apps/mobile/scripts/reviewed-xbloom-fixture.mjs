import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

export function prepareReviewedXBloomFixture(directory) {
  const source = new URL('../src/reviewedXBloomTemperatures.ts', import.meta.url);
  const facts = JSON.parse(readFileSync(new URL('./reviewedXBloomTemperatures.json', source), 'utf8'));
  const module = ts.transpileModule(readFileSync(source, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText.replace('./reviewedXBloomTemperatures.json', './reviewedXBloomTemperatures.json.mjs');
  writeFileSync(join(directory, 'reviewedXBloomTemperatures.mjs'), module);
  writeFileSync(join(directory, 'reviewedXBloomTemperatures.json.mjs'), 'export default ' + JSON.stringify(facts) + ';');
}
