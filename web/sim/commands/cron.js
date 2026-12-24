// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// cron: the clock inside Linux. Each account has a list of jobs, kept where only root can read it.
import { no, ok, options } from '../shell.js';

const ROOT = { name: 'root', groups: ['root'] };
const HEADER = '# m h dom mon dow command\n';

// Makes the spool directories on first use, as the system would have had them from the start.
function spool(machine) {
  for (const dir of ['/var/spool', '/var/spool/cron', '/var/spool/cron/crontabs']) {
    if (!machine.fs.exists(dir)) machine.fs.mkdir(dir, ROOT, 0o700);
  }
}

function crontab(ctx, args) {
  const { machine, session } = ctx;
  // -u NAME works on another account's list, which only root may do
  // -ru NAME is the same as -r -u NAME
  args = args.flatMap(a => (/^-[ler]+u$/.test(a) ? [a.slice(0, -1), '-u'] : [a]));
  const at = args.indexOf('-u');
  let user = session.user;
  if (at >= 0) {
    if (ctx.actor.name !== 'root') return no('crontab: must be privileged to use -u');
    user = args[at + 1];
    if (!user || !machine.users.has(user)) return no(`crontab:  user \`${user ?? ''}' unknown`);
    args = args.filter((_, i) => i !== at && i !== at + 1);
  }
  const { flags } = options('crontab', args, { l: 'list', e: 'edit', r: 'remove' });
  if (flags.size !== 1) return no('usage: crontab -l (list), -e (edit) or -r (remove)');
  const path = '/var/spool/cron/crontabs/' + user;
  const has = machine.fs.exists(path);
  if (flags.has('edit')) {
    spool(machine);
    session.editing = { path, as: 'root' };
    return { out: '', exit: 0, edit: { path, text: has ? machine.fs.read(path, ROOT) : HEADER } };
  }
  if (!has) return no('no crontab for ' + user);
  if (flags.has('remove')) {
    machine.fs.remove(path, ROOT);
    return ok();
  }
  return ok(machine.fs.read(path, ROOT));
}

export default { crontab };
