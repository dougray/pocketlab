// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// tar: packs files into one archive and unpacks them again. The archive is a plain text file here,
// checked strictly when it is read, because anyone can type text into a file.
import { SimError } from '../fs.js';
import { no, ok, options, pathOf } from '../shell.js';

const MAGIC = 'pocketlab-tar 1\n';
const MAX_ENTRIES = 2000;

// The entries of an archive, or null if the text is not a safe one.
export function parseArchive(text) {
  if (typeof text !== 'string' || !text.startsWith(MAGIC)) return null;
  let list;
  try {
    list = JSON.parse(text.slice(MAGIC.length));
  } catch {
    return null;
  }
  if (!Array.isArray(list) || list.length > MAX_ENTRIES) return null;
  for (const e of list) {
    if (!e || typeof e.p !== 'string' || !Number.isInteger(e.m) || e.m < 0 || e.m > 0o777) return null;
    const dir = e.p.endsWith('/');
    if (dir ? e.c !== undefined : typeof e.c !== 'string') return null;
    if (e.p.replace(/\/$/, '').split('/').some(part => part === '' || part === '.' || part === '..')) return null;
  }
  return list.map(({ p, m, c }) => (c === undefined ? { p, m } : { p, m, c }));
}

const fail = (e, name, doing) => { throw new SimError(e.code, `${name}: ${doing}: ${e.message}`); };
const attempt = (name, doing, action) => {
  try {
    return action();
  } catch (e) {
    if (e instanceof SimError) fail(e, name, doing);
    throw e;
  }
};

function create(ctx, archive, sources, verbose, from) {
  const { fs } = ctx.machine;
  const archivePath = pathOf(ctx, archive);
  if (!sources.length) return no('tar: Cowardly refusing to create an empty archive');
  const entries = [];
  const walk = (path, name) => {
    if (path === archivePath) return;
    if (entries.length >= MAX_ENTRIES) throw new SimError('ENOSPC', 'too many files for one archive');
    const info = attempt(name, 'Cannot stat', () => fs.stat(path, ctx.actor));
    if (info.type === 'dir') {
      const names = attempt(name, 'Cannot open', () => fs.list(path, ctx.actor));
      entries.push({ p: name + '/', m: info.mode });
      for (const child of names) walk((path === '/' ? '' : path) + '/' + child, name + '/' + child);
    } else {
      entries.push({ p: name, m: info.mode, c: attempt(name, 'Cannot open', () => fs.read(path, ctx.actor)) });
    }
  };
  for (const source of sources) {
    // like real tar, a leading slash is dropped so an archive can never aim at a fixed place
    const name = source.replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '');
    if (!name || name.split('/').some(part => part === '..' || part === '.')) {
      return no(`tar: ${source}: Pocketlab only packs names inside the current directory tree (no . or ..)`);
    }
    walk(pathOf(from, source), name);
  }
  attempt(archive, 'Cannot write', () => fs.write(archivePath, MAGIC + JSON.stringify(entries), ctx.actor));
  return ok(verbose ? entries.map(e => e.p).join('\n') : '');
}

function unpack(ctx, entries, verbose) {
  const { fs } = ctx.machine;
  const dirs = [];
  for (const e of entries) {
    const at = pathOf(ctx, e.p.replace(/\/$/, ''));
    attempt(e.p, 'Cannot extract', () => {
      if (e.c === undefined) {
        if (fs.exists(at)) {
          if (fs.stat(at, ctx.actor).type !== 'dir') throw new SimError('EEXIST', 'File exists');
        } else {
          fs.mkdir(at, ctx.actor, 0o700);
          dirs.push([at, e.m]);
        }
      } else {
        fs.write(at, e.c, ctx.actor);
        fs.chmod(at, e.m, ctx.actor);
      }
    });
  }
  // a directory's own permissions are applied last, so they cannot stop its contents going in
  for (const [at, mode] of dirs.reverse()) fs.chmod(at, mode, ctx.actor);
  return ok(verbose ? entries.map(e => e.p).join('\n') : '');
}

function tar(ctx, all) {
  // -C DIR: take the names from, or unpack into, that directory
  const at = all.indexOf('-C');
  if (at >= 0 && !all[at + 1]) return no('tar: -C needs a directory');
  const args = at >= 0 ? all.filter((_, i) => i !== at && i !== at + 1) : all;
  let from = ctx;
  if (at >= 0) {
    const dir = pathOf(ctx, all[at + 1]);
    if (attempt(all[at + 1], 'Cannot open', () => ctx.machine.fs.stat(dir, ctx.actor)).type !== 'dir') return no(`tar: ${all[at + 1]}: Not a directory`);
    from = { ...ctx, session: { ...ctx.session, cwd: dir } };
  }
  const given = args.length && /^[cxtzfv]+$/.test(args[0]) ? ['-' + args[0], ...args.slice(1)] : args;
  const { flags, rest } = options('tar', given, { c: 'create', x: 'extract', t: 'list', z: 'gzip', f: 'file', v: 'verbose' });
  if (['create', 'extract', 'list'].filter(f => flags.has(f)).length !== 1) return no('tar: You must give exactly one of -c (create), -x (extract) or -t (list)');
  if (!flags.has('file') || !rest.length) return no('tar: You need -f and then the name of the archive');
  const [archive, ...sources] = rest;
  if (flags.has('create')) return create(ctx, archive, sources, flags.has('verbose'), from);
  const text = attempt(archive, 'Cannot open', () => ctx.machine.fs.read(pathOf(ctx, archive), ctx.actor));
  const entries = parseArchive(text);
  if (!entries) return no('tar: This does not look like a tar archive');
  if (flags.has('list')) return ok(entries.map(e => e.p).join('\n'));
  return unpack(from, entries, flags.has('verbose'));
}

export default { tar };
