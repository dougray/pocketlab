// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const FILE = '/var/spool/cron/crontabs/learner';

test('a new account has no scheduled jobs', () => {
  const { con } = setup();
  const r = con('crontab -l');
  assert.equal(r.exit, 1);
  assert.equal(r.out, 'no crontab for learner');
});

test('crontab -e opens the editor, and what is saved is listed back', () => {
  const { world, con } = setup();
  const r = con('crontab -e');
  assert.equal(r.exit, 0);
  assert.equal(r.edit.path, FILE);
  assert.match(r.edit.text, /^# m h dom mon dow command/);
  assert.equal(world.save('console', FILE, '30 3 * * * /home/learner/a.sh\n').exit, 0);
  assert.equal(con('crontab -l').out.trim(), '30 3 * * * /home/learner/a.sh');
  // editing again starts from what is there
  assert.equal(con('crontab -e').edit.text, '30 3 * * * /home/learner/a.sh\n');
});

test('crontab -r removes the whole list, and says so when there is none', () => {
  const { world, con } = setup();
  assert.equal(con('crontab -r').exit, 1);
  con('crontab -e');
  world.save('console', FILE, '* * * * * x\n');
  assert.equal(con('crontab -r').exit, 0);
  assert.equal(con('crontab -l').exit, 1);
});

test('the spool directory is not readable by an ordinary user, and unknown options are refused', () => {
  const { world, con } = setup();
  con('crontab -e');
  world.save('console', FILE, '* * * * * x\n');
  assert.match(con(`cat ${FILE}`).out, /Permission denied/);
  assert.notEqual(con('crontab -x').exit, 0);
  assert.notEqual(con('crontab').exit, 0);
});

test('scheduled jobs survive saving the world', () => {
  const { world, con } = setup();
  con('crontab -e');
  world.save('console', FILE, '5 4 * * * y\n');
  const again = World.from(JSON.parse(JSON.stringify(world)));
  assert.equal(again.run('console', 'crontab -l').out.trim(), '5 4 * * * y');
});

test('crontab is in the manual', () => {
  const { con } = setup();
  assert.match(con('man crontab').out, /crontab/);
});
