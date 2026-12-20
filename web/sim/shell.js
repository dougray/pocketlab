// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Splitting a typed line into words, and finding the command for it.

import { SimError, resolve } from './fs.js';

export class Unknown extends Error {
  constructor(what, exit = 2) {
    super('Pocketlab does not pretend that yet: ' + what);
    this.exit = exit;
  }
}

export const ok = (out = '') => ({ out, exit: 0 });
export const no = (out, exit = 1) => ({ out, exit });

// Phone keyboards like to "improve" what is typed.
function plain(line) {
  return line.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'")
    .replace(/(^|\s)—/g, '$1--').replace(/(^|\s)–/g, '$1-').replace(/\u00a0/g, ' ');
}

export function tokenize(line) {
  const text = plain(line);
  const words = [];
  let redirect = null;
  let word = null;
  let quote = null;
  const end = () => {
    if (word === null) return;
    if (redirect && redirect.target === null) redirect.target = word;
    else words.push(word);
    word = null;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      word = word ?? '';
    } else if (c === '\\' && i + 1 < text.length) {
      word = (word ?? '') + text[++i];
    } else if (c === ' ' || c === '\t') {
      end();
    } else if (c === '>') {
      end();
      if (redirect) throw new Unknown('two redirections');
      const append = text[i + 1] === '>';
      if (append) i++;
      redirect = { append, target: null };
    } else if ('|;&<*?`$'.includes(c)) {
      throw new Unknown(c);
    } else {
      word = (word ?? '') + c;
    }
  }
  if (quote) throw new Unknown('a quote left open');
  end();
  if (redirect && redirect.target === null) throw new Unknown('a redirection with no file');
  return { words, redirect };
}

// options(name, args, { a: 'all', all: 'all' }) -> { flags, rest }
export function options(name, args, spec = {}) {
  const flags = new Set();
  const rest = [];
  let done = false;
  for (const arg of args) {
    if (done || arg === '-' || !arg.startsWith('-')) rest.push(arg);
    else if (arg === '--') done = true;
    else {
      const keys = arg.startsWith('--') ? [arg.slice(2)] : [...arg.slice(1)];
      for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(spec, key)) throw new Unknown(name + ' ' + arg);
        flags.add(spec[key]);
      }
    }
  }
  return { flags, rest };
}

export const pathOf = (ctx, path) => resolve(path, ctx.session.cwd, ctx.machine.users.home(ctx.session.user));

export const needRoot = (ctx, message) => (ctx.actor.name === 'root' ? null : no(message));

// Runs one command; filesystem errors become the usual Linux messages.
export function execute(ctx, words) {
  const [name, ...args] = words;
  const command = ctx.world.commands.get(name);
  if (!command) {
    const lower = name.toLowerCase();
    if (lower !== name && ctx.world.commands.has(lower)) return no(`${name}: command not found. Linux cares about capitals: try ${lower}`, 127);
    throw new Unknown(name.slice(0, 80), 127);
  }
  try {
    return command(ctx, args);
  } catch (e) {
    if (e instanceof SimError) return no(`${name}: ${e.message}`);
    throw e;
  }
}
