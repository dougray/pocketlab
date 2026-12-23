// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Finding out where the room on the disk went, and getting it back.
import { SimError } from '../fs.js';
import { no, ok, options, pathOf } from '../shell.js';

// Sizes as df, du and ls -h write them: 0, 512, 4.0K, 13G.
export function human(size) {
  if (size < 1024) return String(size);
  let n = size;
  let unit = -1;
  do {
    n /= 1024;
    unit += 1;
  } while (n >= 1023.5 && unit < 2);
  return (n < 9.95 ? n.toFixed(1) : String(Math.round(n))) + 'KMG'[unit];
}

function df(ctx, args) {
  const { flags, rest } = options('df', args, { h: 'human' });
  const { fs } = ctx.machine;
  // there is only one disk, so any path that exists is on it
  for (const name of rest) {
    if (!fs.exists(pathOf(ctx, name))) return no(`df: ${name}: No such file or directory`);
  }
  const used = fs.used();
  const show = n => (flags.has('human') ? human(n) : String(Math.ceil(n / 1024)));
  // narrow enough for a phone when the sizes are short
  const width = flags.has('human') ? 5 : 9;
  const row = (a, b, c, d, e, f) => `${a.padEnd(10)} ${b.padStart(width)} ${c.padStart(width)} ${d.padStart(width)} ${e.padStart(4)} ${f}`;
  return ok([
    row('Filesystem', flags.has('human') ? 'Size' : '1K-blocks', 'Used', 'Avail', 'Use%', 'Mounted on'),
    row('/dev/root', show(fs.capacity), show(used), show(Math.max(0, fs.capacity - used)), `${Math.min(100, Math.ceil((used / fs.capacity) * 100))}%`, '/'),
  ].join('\n'));
}

function du(ctx, args) {
  const { flags, rest } = options('du', args, { s: 'summary', h: 'human' });
  const { fs } = ctx.machine;
  const out = [];
  let exit = 0;
  const line = (size, name) => `${flags.has('human') ? human(size) : Math.ceil(size / 1024)}\t${name}`;
  const fail = message => {
    out.push(message);
    exit = 1;
  };

  // The size of a directory and all under it, listing each directory inside on the way.
  const walk = (path, name, list) => {
    const info = fs.stat(path, ctx.actor);
    let total = info.size;
    if (info.type !== 'dir') return total;
    try {
      for (const child of fs.list(path, ctx.actor)) {
        const to = (path === '/' ? '' : path) + '/' + child;
        const as = (name === '/' ? '' : name) + '/' + child;
        const inner = fs.stat(to, ctx.actor);
        total += walk(to, as, list);
        if (inner.type === 'dir' && list) out.push(line(sizes.get(to), as));
      }
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      fail(`du: cannot read directory '${name}': ${e.message}`);
    }
    sizes.set(path, total);
    return total;
  };
  const sizes = new Map();

  for (const name of rest.length ? rest : ['.']) {
    try {
      const total = walk(pathOf(ctx, name), name, !flags.has('summary'));
      out.push(line(total, name));
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      fail(`du: cannot access '${name}': ${e.message}`);
    }
  }
  return { out: out.join('\n'), exit };
}

function truncate(ctx, args) {
  const [first, ...others] = args;
  const names = first === '-s0' ? others : first === '-s' && others[0] === '0' ? others.slice(1) : null;
  if (!names || names.length !== 1) return no('usage: truncate -s 0 FILE (Pocketlab only empties files)');
  ctx.machine.fs.write(pathOf(ctx, names[0]), '', ctx.actor);
  return ok();
}

export default { df, du, truncate };
