// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Pretend accounts. Nothing here is real security; the page tells learners never to use a real password.

// FNV-1a: a small token so a saved lesson does not hold the typed text. It is short and could be guessed back.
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
    this.map.set(name, { groups: [name], pass: null, locked: false });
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

  // A new password also unlocks, as on Linux.
  setPassword(name, typed) { Object.assign(this.map.get(name), { pass: token(name, typed), locked: false }); }

  // Locking stops the password working. SSH keys are a different door and still open.
  setLocked(name, locked) { this.map.get(name).locked = locked; }
  isLocked(name) { return Boolean(this.map.get(name)?.locked); }

  checkPassword(name, typed) {
    const user = this.map.get(name);
    return Boolean(user && !user.locked && user.pass && user.pass === token(name, typed));
  }

  canSudo(name) { return name === 'root' || Boolean(this.map.get(name)?.groups.includes('sudo')); }

  toJSON() { return [...this.map]; }

  static from(json) {
    const users = new Users();
    users.map = new Map(json.map(([name, user]) => [name, { groups: [...user.groups], pass: user.pass, locked: Boolean(user.locked) }]));
    return users;
  }
}
