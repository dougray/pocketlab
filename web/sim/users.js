// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Pretend accounts. Nothing here is real security: the point is only that a typed password is never stored.

// FNV-1a: a small one-way token, so a saved lesson never holds what the learner typed.
function token(name, typed) {
  let hash = 0x811c9dc5;
  for (const ch of name + '\n' + typed) hash = Math.imul(hash ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return hash.toString(16);
}

export class Users {
  constructor() {
    this.map = new Map();
    this.add('root');
  }

  has(name) { return this.map.has(name); }
  names() { return [...this.map.keys()]; }
  home(name) { return name === 'root' ? '/root' : '/home/' + name; }

  add(name) {
    this.map.set(name, { groups: [name], pass: null });
  }

  remove(name) { this.map.delete(name); }

  addToGroup(name, group) {
    const user = this.map.get(name);
    if (!user.groups.includes(group)) user.groups.push(group);
  }

  actor(name) {
    const user = this.map.get(name);
    return { name, groups: user ? [...user.groups] : [name] };
  }

  setPassword(name, typed) { this.map.get(name).pass = token(name, typed); }

  checkPassword(name, typed) {
    const user = this.map.get(name);
    return Boolean(user && user.pass && user.pass === token(name, typed));
  }

  canSudo(name) { return name === 'root' || Boolean(this.map.get(name)?.groups.includes('sudo')); }

  toJSON() { return [...this.map]; }

  static from(json) {
    const users = new Users();
    users.map = new Map(json.map(([name, user]) => [name, { groups: [...user.groups], pass: user.pass }]));
    return users;
  }
}
