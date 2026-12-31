import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Every row belongs to a user (ADR-0009), so a service function that is
// handed the id of a session, cycle, feedback item, skill, document or alert
// must also be handed the user, and check the row is theirs. This walks the
// server code, so a new function that takes an id without `userId` fails
// here; isolation.test.ts checks the behaviour through the routes.

const SRC = path.resolve(__dirname, '../../..');

/** Folders whose exported functions the route handlers call. */
const SERVICE_DIRS = [
  ...fs
    .readdirSync(path.join(SRC, 'features'))
    .map((feature) => path.join(SRC, 'features', feature, 'server')),
  path.join(SRC, 'lib', 'services'),
  path.join(SRC, 'lib', 'api'),
];

/** Functions that take an id but read no user's data, each with the reason. */
const EXEMPT: Record<string, string> = {
  'lib/services/skill-executions.ts#computeSkillId':
    'Hashes its arguments; reads nothing.',
  'lib/services/skill-executions.ts#registerSkillExecutions':
    "Called only while indexing a session the caller has just confirmed is the user's.",
  'lib/services/job-control.ts#registerJob':
    'Process bookkeeping for a cycle its caller created.',
  'lib/services/job-control.ts#unregisterJob':
    'Process bookkeeping for a cycle its caller created.',
  'lib/services/job-control.ts#isJobRunning':
    'Process bookkeeping for a cycle its caller created.',
  'lib/services/job-control.ts#isJobCancelled':
    'Process bookkeeping for a cycle its caller created.',
  'lib/services/job-control.ts#cancelJob':
    "Routes call it only after finding the cycle among the user's.",
  'lib/services/claude-cli.ts#writePermissionHookSettings':
    'Writes a settings file for a cycle its caller created.',
  'lib/services/single-flight.ts#singleFlight': 'Takes a key, not a row id.',
  'lib/services/external-dirs.ts#findExternalSkillDirsFromSession':
    'Reads a transcript path its caller looked up for the user.',
  'features/feedback/server/improvement-prompt.ts#generateImprovementPrompt':
    'Formats feedback items its caller loaded for the user; reads nothing.',
  'features/skills/server/context-document-upload.ts#contextDocumentsDir':
    'Builds a folder path; reads nothing.',
  'features/skills/server/skill-definition.ts#resolveSkillProjectCwd':
    "Reads this machine's transcripts, not the database.",
  'features/skills/server/skill-visibility.ts#skillVisibleTo':
    'Builds the visibility condition itself; takes the user.',
};

/** A parameter naming a row: `id`, `sessionId`, `cycleIds`... A data source id names a folder, not a row. */
const isIdParam = (name: string) =>
  name !== 'sourceId' && /(^id$|Id$|Ids$)/.test(name);

interface ExportedFunction {
  key: string;
  params: string[];
}

function exportedFunctions(file: string): ExportedFunction[] {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const relative = path.relative(SRC, file).split(path.sep).join('/');
  const found: ExportedFunction[] = [];
  const isExported = (node: ts.Node) =>
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    );
  const names = (params: ts.NodeArray<ts.ParameterDeclaration>) =>
    params.map((p) => p.name.getText(source));

  for (const statement of source.statements) {
    if (!isExported(statement)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      found.push({
        key: `${relative}#${statement.name.text}`,
        params: names(statement.parameters),
      });
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const init = declaration.initializer;
        if (
          init &&
          (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
        ) {
          found.push({
            key: `${relative}#${declaration.name.getText(source)}`,
            params: names(init.parameters),
          });
        }
      }
    }
  }
  return found;
}

const functions = SERVICE_DIRS.filter((dir) => fs.existsSync(dir))
  .flatMap((dir) =>
    fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map((name) => path.join(dir, name)),
  )
  .flatMap(exportedFunctions);

const takingIds = functions.filter((f) =>
  f.params.some((p) => p !== 'userId' && isIdParam(p)),
);

describe('service functions that take an id', () => {
  it('are found', () => {
    expect(takingIds.length).toBeGreaterThan(40);
    for (const key of Object.keys(EXEMPT)) {
      expect(functions.map((f) => f.key)).toContain(key);
    }
  });

  it.each(takingIds.filter((f) => !EXEMPT[f.key]))(
    '$key takes the signed-in user before any id',
    ({ params }) => {
      const firstId = params.findIndex((p) => p !== 'userId' && isIdParam(p));
      expect(params.indexOf('userId')).toBeGreaterThanOrEqual(0);
      expect(params.indexOf('userId')).toBeLessThan(firstId);
    },
  );
});
