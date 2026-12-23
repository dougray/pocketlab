// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// A small in-memory filesystem with Unix owners and permission bits.

export class SimError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const MESSAGES = {
  ENOENT: 'No such file or directory',
  EACCES: 'Permission denied',
  EEXIST: 'File exists',
  ENOTDIR: 'Not a directory',
  EISDIR: 'Is a directory',
  ENOTEMPTY: 'Directory not empty',
  EPERM: 'Operation not permitted',
  ENOSPC: 'No space left on device',
  EINVAL: 'Invalid argument',
};
const fail = code => { throw new SimError(code, MESSAGES[code]); };

const MAX_FILE = 65536;
const MAX_NODES = 2000;

const GIB = 1024 ** 3;
// The pretend disk: how big it is, and how much the system itself takes.
const CAPACITY = 16 * GIB;
const SYSTEM = 3 * GIB;
// A file's size on the pretend disk. Huge files hold a little real text and claim the rest.
const bytes = n => n.content.length + (n.bulk ?? 0);

export function resolve(path, cwd, home) {
  let p = path;
  if (p === '~' || p.startsWith('~/')) p = home + p.slice(1);
  if (!p.startsWith('/')) p = cwd + '/' + p;
  const out = [];
  for (const part of p.split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return '/' + out.join('/');
}

function node(type, actor, mode) {
  const n = { type, owner: actor.name, group: actor.groups[0], mode };
  if (type === 'dir') n.children = new Map();
  else n.content = '';
  return n;
}

function allowed(n, actor, bit) {
  if (actor.name === 'root') return true;
  let shift = 0;
  if (n.owner === actor.name) shift = 6;
  else if (actor.groups.includes(n.group)) shift = 3;
  return ((n.mode >> shift) & bit) === bit;
}
const need = (n, actor, bit) => { if (!allowed(n, actor, bit)) fail('EACCES'); };

export class FileSystem {
  constructor() {
    this.root = node('dir', { name: 'root', groups: ['root'] }, 0o755);
    this.count = 1;
    this.capacity = CAPACITY;
  }

  used(n = this.root) {
    if (n !== this.root && n.type !== 'dir') return bytes(n);
    let total = n === this.root ? SYSTEM : 0;
    for (const child of n.children.values()) total += this.used(child);
    return total;
  }

  // Refuses anything that would need more room than the disk has left.
  room(more) {
    if (more > 0 && this.used() + more > this.capacity) fail('ENOSPC');
  }

  // Makes a file claim this much more room than the text it holds.
  inflate(path, more) {
    this.lookup(path, { name: 'root', groups: ['root'] }).bulk = more;
  }

  huge(path) {
    return this.exists(path) && this.lookup(path, { name: 'root', groups: ['root'] }).bulk > 0;
  }

  // The node at an absolute path; every directory on the way needs x.
  lookup(path, actor) {
    let current = this.root;
    for (const part of path.split('/').filter(Boolean)) {
      if (current.type !== 'dir') fail('ENOTDIR');
      need(current, actor, 1);
      current = current.children.get(part);
      if (!current) fail('ENOENT');
    }
    return current;
  }

  parent(path, actor) {
    const at = path.lastIndexOf('/');
    const name = path.slice(at + 1);
    if (!name) fail('EPERM');
    const dir = this.lookup(path.slice(0, at) || '/', actor);
    if (dir.type !== 'dir') fail('ENOTDIR');
    need(dir, actor, 1);
    return { dir, name };
  }

  exists(path) {
    try {
      this.lookup(path, { name: 'root', groups: ['root'] });
      return true;
    } catch {
      return false;
    }
  }

  stat(path, actor) {
    const n = this.lookup(path, actor);
    return { type: n.type, owner: n.owner, group: n.group, mode: n.mode, size: n.type === 'dir' ? 4096 : bytes(n) };
  }

  list(path, actor) {
    const n = this.lookup(path, actor);
    if (n.type !== 'dir') fail('ENOTDIR');
    need(n, actor, 4);
    return [...n.children.keys()].sort();
  }

  read(path, actor) {
    const n = this.lookup(path, actor);
    if (n.type === 'dir') fail('EISDIR');
    need(n, actor, 4);
    return n.content;
  }

  add(dir, name, child, actor) {
    need(dir, actor, 2);
    if (this.count >= MAX_NODES) fail('ENOSPC');
    this.count += 1;
    dir.children.set(name, child);
  }

  write(path, text, actor, { append = false, keepBulk = append } = {}) {
    const { dir, name } = this.parent(path, actor);
    let file = dir.children.get(name);
    if (file && file.type === 'dir') fail('EISDIR');
    const content = append && file ? file.content + text : text;
    if (content.length > MAX_FILE) fail('ENOSPC');
    const bulk = keepBulk && file ? file.bulk ?? 0 : 0;
    if (file) need(file, actor, 2);
    this.room(content.length + bulk - (file ? bytes(file) : 0));
    if (!file) {
      file = node('file', actor, 0o644);
      this.add(dir, name, file, actor);
    }
    file.content = content;
    if (bulk) file.bulk = bulk;
    else delete file.bulk;
  }

  mkdir(path, actor, mode = 0o755) {
    const { dir, name } = this.parent(path, actor);
    if (dir.children.has(name)) fail('EEXIST');
    this.room(1);
    this.add(dir, name, node('dir', actor, mode), actor);
  }

  remove(path, actor, { recursive = false } = {}) {
    const { dir, name } = this.parent(path, actor);
    const target = dir.children.get(name);
    if (!target) fail('ENOENT');
    need(dir, actor, 2);
    if (target.type === 'dir') {
      if (!recursive) fail('EISDIR');
      this.checkRemovable(target, actor);
    }
    dir.children.delete(name);
    this.count -= this.size(target);
  }

  checkRemovable(dir, actor) {
    if (!dir.children.size) return;
    need(dir, actor, 7);
    for (const child of dir.children.values()) if (child.type === 'dir') this.checkRemovable(child, actor);
  }

  size(n) {
    let total = 1;
    if (n.type === 'dir') for (const child of n.children.values()) total += this.size(child);
    return total;
  }

  clone(n, actor) {
    const copy = node(n.type, actor, n.mode);
    if (n.type === 'file') {
      need(n, actor, 4);
      copy.content = n.content;
      if (n.bulk) copy.bulk = n.bulk;
    } else {
      need(n, actor, 5);
      for (const [name, child] of n.children) copy.children.set(name, this.clone(child, actor));
    }
    return copy;
  }

  copy(from, to, actor) {
    const source = this.lookup(from, actor);
    if (source.type === 'dir' && (to + '/').startsWith(from + '/')) fail('EINVAL');
    if (source.type === 'file') {
      const text = this.read(from, actor);
      this.room(bytes(source) - (this.exists(to) ? this.used(this.lookup(to, actor)) : 0));
      this.write(to, text, actor);
      if (source.bulk) this.lookup(to, actor).bulk = source.bulk;
      return;
    }
    const { dir, name } = this.parent(to, actor);
    if (dir.children.has(name)) fail('EEXIST');
    if (this.count + this.size(source) > MAX_NODES) fail('ENOSPC');
    this.room(this.used(source));
    const copy = this.clone(source, actor);
    this.add(dir, name, copy, actor);
    this.count += this.size(copy) - 1;
  }

  move(from, to, actor) {
    if ((to + '/').startsWith(from + '/')) fail('EINVAL');
    const source = this.parent(from, actor);
    const n = source.dir.children.get(source.name);
    if (!n) fail('ENOENT');
    const target = this.parent(to, actor);
    need(source.dir, actor, 2);
    need(target.dir, actor, 2);
    const old = target.dir.children.get(target.name);
    if (old && old.type === 'dir') fail('EEXIST');
    if (old) this.count -= 1;
    source.dir.children.delete(source.name);
    target.dir.children.set(target.name, n);
  }

  chmod(path, mode, actor) {
    const n = this.lookup(path, actor);
    if (actor.name !== 'root' && actor.name !== n.owner) fail('EPERM');
    n.mode = mode & 0o777;
  }

  chown(path, owner, group, actor) {
    const n = this.lookup(path, actor);
    if (actor.name !== 'root') fail('EPERM');
    if (owner) n.owner = owner;
    if (group) n.group = group;
  }

  toJSON() {
    const pack = n => ({
      t: n.type, o: n.owner, g: n.group, m: n.mode,
      ...(n.type === 'dir' ? { c: [...n.children].map(([name, child]) => [name, pack(child)]) } : { d: n.content, ...(n.bulk ? { b: n.bulk } : {}) }),
    });
    return pack(this.root);
  }

  static from(json) {
    const fs = new FileSystem();
    let count = 0;
    const unpack = p => {
      count += 1;
      const n = { type: p.t, owner: p.o, group: p.g, mode: p.m };
      if (p.t === 'dir') n.children = new Map(p.c.map(([name, child]) => [name, unpack(child)]));
      else {
        n.content = String(p.d);
        if (p.b) n.bulk = Number(p.b);
      }
      return n;
    };
    fs.root = unpack(json);
    fs.count = count;
    return fs;
  }
}
