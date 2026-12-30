#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, formatHelp } from '../src/cli/args.mjs';
import {
  cmdRun,
  cmdGraph,
  cmdList,
  cmdValidate,
  cmdExplain,
  cmdCache,
  cmdMatrix,
  cmdInit,
  cmdDoctor,
} from '../src/cli/commands.mjs';
import { formatError } from '../src/errors.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));

async function main() {
  const { command, flags, positionals } = parseArgs(process.argv.slice(2));
  if (flags.version) {
    process.stdout.write(`forgeflow ${pkg.version}\n`);
    return 0;
  }
  if (flags.help || command === 'help') {
    process.stdout.write(`${formatHelp()}\n`);
    return 0;
  }
  const ctx = { flags, positionals };
  switch (command) {
    case 'run': return cmdRun(ctx);
    case 'graph': return cmdGraph(ctx);
    case 'list': return cmdList(ctx);
    case 'validate': return cmdValidate(ctx);
    case 'explain': return cmdExplain(ctx);
    case 'cache': return cmdCache(ctx);
    case 'matrix': return cmdMatrix(ctx);
    case 'init': return cmdInit(ctx);
    case 'doctor': return cmdDoctor(ctx);
    default:
      process.stderr.write(`Unknown command "${command}". Run "forgeflow --help".\n`);
      return 1;
  }
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((err) => {
    process.stderr.write(`${formatError(err)}\n`);
    process.exitCode = 1;
  });
