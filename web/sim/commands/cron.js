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
  const { flags } = options('crontab', args, { l: 'list', e: 'edit', r: 'remove' });
  if (flags.size !== 1) return no('usage: crontab -l (list), -e (edit) or -r (remove)');
  const { machine, session } = ctx;
  const path = '/var/spool/cron/crontabs/' + session.user;
  const has = machine.fs.exists(path);
  if (flags.has('edit')) {
    spool(machine);
    session.editing = { path, as: 'root' };
    return { out: '', exit: 0, edit: { path, text: has ? machine.fs.read(path, ROOT) : HEADER } };
  }
  if (!has) return no('no crontab for ' + session.user);
  if (flags.has('remove')) {
    machine.fs.remove(path, ROOT);
    return ok();
  }
  return ok(machine.fs.read(path, ROOT));
}

export default { crontab };
