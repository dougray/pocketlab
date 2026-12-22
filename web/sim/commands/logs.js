// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Reading parts of files, which is how logs are read: head, tail and grep.
import { SimError } from '../fs.js';
import { no, ok, options, pathOf } from '../shell.js';

// The file's lines, or the reason it cannot be read, worded as the command would.
function lines(ctx, command, name) {
  try {
    const text = ctx.machine.fs.read(pathOf(ctx, name), ctx.actor).replace(/\n$/, '');
    return { list: text ? text.split('\n') : [] };
  } catch (e) {
    if (e instanceof SimError) return { error: `${command}: ${name}: ${e.message}` };
    throw e;
  }
}

// head and tail take -n 3, -n3 or -3; without it they show ten lines.
function end(command, take) {
  return (ctx, args) => {
    let count = 10;
    const rest = [];
    for (let i = 0; i < args.length; i++) {
      const short = /^-n?(\d+)$/.exec(args[i]);
      if (short) count = Number(short[1]);
      else if (args[i] === '-n') {
        if (!/^\d+$/.test(args[++i] ?? '')) return no(`${command}: give -n a number of lines`);
        count = Number(args[i]);
      } else rest.push(...options(command, [args[i]]).rest);
    }
    if (rest.length !== 1) return no(`${command}: give it one file to show`);
    const { list, error } = lines(ctx, command, rest[0]);
    return error ? no(error) : ok(take(list, count).join('\n'));
  };
}

function grep(ctx, args) {
  const { flags, rest } = options('grep', args, { i: 'anycase', n: 'numbers', c: 'count' });
  if (rest.length !== 2) return no('usage: grep [-i] [-n] [-c] WORD FILE', 2);
  const [word, name] = rest;
  const { list, error } = lines(ctx, 'grep', name);
  if (error) return no(error, 2);
  const fold = text => (flags.has('anycase') ? text.toLowerCase() : text);
  const found = list.map((line, i) => [i + 1, line]).filter(([, line]) => fold(line).includes(fold(word)));
  const out = flags.has('count') ? String(found.length) : found.map(([n, line]) => (flags.has('numbers') ? `${n}:${line}` : line)).join('\n');
  return { out, exit: found.length ? 0 : 1 };
}

export default {
  head: end('head', (list, n) => list.slice(0, n)),
  tail: end('tail', (list, n) => list.slice(Math.max(0, list.length - n))),
  grep,
};
