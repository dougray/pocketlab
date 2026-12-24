// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { LessonRun } from '../web/lessons/engine.js';
import { allows } from '../web/lessons/checks.js';
import { LESSONS } from '../web/lessons/index.js';
import { solutions } from './solutions.js';

function play(run, actions) {
  for (const [kind, a, b, c] of actions) {
    if (kind === 'answer') assert.ok(run.answer(a), `answer ${a} was refused at step ${run.step}`);
    else if (kind === 'save') assert.equal(run.world.save(a, b, c).exit, 0);
    else run.world.run(kind, a);
    run.after();
  }
}

test('there are nineteen lessons with unique ids', () => {
  assert.equal(LESSONS.length, 19);
  assert.equal(new Set(LESSONS.map(l => l.id)).size, 19);
  assert.deepEqual(Object.keys(solutions), LESSONS.map(l => l.id));
});

for (const lesson of LESSONS) {
  test(`${lesson.id}: a correct run finishes it, for many seeds`, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = new LessonRun(lesson, { seed });
      play(run, solutions[lesson.id](run.vars));
      assert.ok(run.done, `seed ${seed} stopped at step ${run.step}`);
    }
  });

  test(`${lesson.id}: doing nothing does nothing`, () => {
    const run = new LessonRun(lesson, { seed: 3 });
    run.after();
    assert.equal(run.step, 0);
    assert.ok(!run.done);
    assert.ok(!run.asking);
  });

  test(`${lesson.id}: no task or hint gives a whole command away`, () => {
    const run = new LessonRun(lesson, { seed: 5 });
    const lines = solutions[lesson.id](run.vars).filter(([kind, line]) =>
      (kind === 'console' || kind === 'laptop') && run.world.commands.has(line.split(' ')[0])).map(([, line]) => line);
    const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const step of lesson.steps) {
      const text = `${step.task(run.vars)} ${step.hint(run.vars)}`;
      for (const line of lines) assert.doesNotMatch(text, new RegExp(`(^|[^\\w-])${escape(line)}($|[^\\w-])`), `${line} in: ${text}`);
    }
  });

  test(`${lesson.id}: progress survives saving`, () => {
    const run = new LessonRun(lesson, { seed: 2 });
    const actions = solutions[lesson.id](run.vars);
    // cut where no command is waiting for an answer
    let cut = Math.floor(actions.length / 2);
    play(run, actions.slice(0, cut));
    while (run.world.session('console').pending || run.world.session('laptop').pending) play(run, [actions[cut++]]);
    const again = LessonRun.from(JSON.parse(JSON.stringify(run)), lesson);
    play(again, actions.slice(cut));
    assert.ok(again.done);
  });
}

test('names differ between attempts', () => {
  const names = new Set();
  for (let seed = 1; seed <= 20; seed++) names.add(new LessonRun(LESSONS[2], { seed }).vars.name);
  assert.ok(names.size > 3);
});

test('work done early counts when its step is reached', () => {
  const run = new LessonRun(LESSONS[4], { seed: 1 });
  run.world.run('console', 'sudo apt update');
  run.world.run('console', 'sudo apt install -y nginx');
  run.world.run('console', 'curl localhost');
  run.after();
  assert.ok(run.asking);
});

test('lesson 9 is not done while any one fault remains', () => {
  const lesson = LESSONS[8];
  const fixes = run => ['sudo systemctl start nginx', 'sudo chmod 644 /var/www/html/index.html', `sudo ufw allow ${run.vars.port}`];
  for (let left = 0; left < 3; left++) {
    const run = new LessonRun(lesson, { seed: 4 });
    run.world.run('laptop', `curl pocket:${run.vars.port}`);
    fixes(run).forEach((line, i) => { if (i !== left) run.world.run('console', line); run.after(); });
    run.world.run('laptop', `curl pocket:${run.vars.port}`);
    run.after();
    assert.ok(!run.done, `done with fault ${left} still there`);
  }
});

test('a lock-out is explained and can be undone from the server itself', () => {
  const lesson = LESSONS[7];
  const run = new LessonRun(lesson, { seed: 1 });
  run.world.run('console', 'sudo apt install -y ufw');
  run.world.run('console', 'sudo ufw enable');
  run.world.run('console', 'y');
  run.after();
  assert.match(run.hint(), /server's own screen/);
  run.world.run('console', 'sudo ufw allow ssh');
  assert.doesNotMatch(run.hint(), /locked out/);
});

test('lesson 11: an archive missing a file does not count as the backup', () => {
  const run = new LessonRun(LESSONS[10], { seed: 6 });
  const { dir, files, archive } = run.vars;
  run.world.run('console', `tar -czf ${archive} ${dir}/${files[0].name}`);
  run.after();
  assert.equal(run.step, 0);
  run.world.run('console', `tar -czf ${archive} ${dir}`);
  run.after();
  assert.equal(run.step, 1);
});

test('lesson 12: every line of the log is not the same as finding the 404s', () => {
  const run = new LessonRun(LESSONS[11], { seed: 6 });
  run.step = 3;
  run.world.run('console', 'sudo cat /var/log/nginx/access.log');
  run.after();
  assert.ok(!run.asking);
});

test('lesson 12: any way of showing the last three lines counts', () => {
  for (const line of ['sudo tail /var/log/nginx/access.log -n 3', 'sudo  tail  -n 3 "/var/log/nginx/access.log"', 'sudo tail -3 /var/log/nginx/access.log']) {
    const run = new LessonRun(LESSONS[11], { seed: 6 });
    run.step = 4;
    run.world.run('console', line);
    run.after();
    assert.ok(run.asking, line);
  }
});

const updating = (...lines) => {
  const run = new LessonRun(LESSONS[12], { seed: 6 });
  for (const line of lines) { run.world.run('console', line); run.after(); }
  return run;
};
const upgraded = ['sudo apt update', 'apt list --upgradable', 'cp /etc/nginx/nginx.conf nginx.conf.bak', 'sudo apt upgrade -y', 'cat /var/run/reboot-required'];

test('lesson 13: restarting without enabling the web server leaves it to be fixed', () => {
  const run = updating(...upgraded, 'sudo reboot');
  assert.equal(run.step, 5);
  for (const line of ['sudo systemctl enable nginx']) { run.world.run('console', line); run.after(); }
  assert.equal(run.step, 7);
  run.world.run('console', 'curl localhost');
  run.after();
  assert.ok(!run.asking);
  for (const line of ['sudo systemctl start nginx', 'curl localhost']) { run.world.run('console', line); run.after(); }
  assert.ok(run.asking);
});

test('lesson 13: a page fetched before the restart does not prove it came back', () => {
  const run = updating(...upgraded, 'curl localhost', 'sudo systemctl enable nginx');
  assert.equal(run.step, 6);
  run.world.run('console', 'sudo reboot');
  run.after();
  assert.equal(run.step, 7);
  assert.ok(!run.asking);
});

test('lesson 13: a restart before the upgrade does not count as the restart after it', () => {
  const run = updating('sudo systemctl enable nginx', 'sudo reboot', ...upgraded);
  assert.equal(run.step, 6);
});

test('lesson 13: a directory where the backup should go does not freeze the lesson', () => {
  const run = updating('sudo apt update', 'apt list --upgradable', 'mkdir nginx.conf.bak');
  assert.equal(run.step, 2);
  for (const line of ['rmdir nginx.conf.bak', 'rm -r nginx.conf.bak', 'cp /etc/nginx/nginx.conf nginx.conf.bak']) { run.world.run('console', line); run.after(); }
  assert.equal(run.step, 3);
});

test('lesson 13: no settings file and no copy is not a backup', () => {
  const run = updating('sudo apt update', 'apt list --upgradable', 'sudo rm /etc/nginx/nginx.conf');
  assert.equal(run.step, 2);
});

test('lesson 13: the restart file has to be read, not just named', () => {
  const run = updating(...upgraded.slice(0, 4), 'echo reboot-required', 'ls /var/run/reboot-required');
  assert.equal(run.step, 4);
});

test('lesson 13: other ways of restarting and fetching count', () => {
  for (const boot of ['sudo reboot now', 'sudo systemctl reboot']) {
    const run = updating(...upgraded, 'curl localhost', 'sudo systemctl enable nginx', boot);
    assert.equal(run.step, 7, boot);
    assert.ok(!run.asking, boot);
    run.world.run('console', 'sudo curl localhost');
    run.after();
    assert.ok(run.asking, boot);
  }
});

const con = (...lines) => lines.map(l => ['console', l]);
const lap = (...lines) => lines.map(l => ['laptop', l]);
const disk = () => new LessonRun(LESSONS[13], { seed: 4 });

test('lesson14: starts with a full disk and a failing save', () => {
  const run = disk();
  assert.match(run.world.run('console', 'df -h').out, /100%/);
  assert.match(run.world.run('console', `echo ${run.vars.note} > note.txt`).out, /No space left/);
});

test('lesson14: removing the big log works as well as emptying it', () => {
  const run = disk();
  const v = run.vars;
  play(run, [...con(`echo ${v.note} > note.txt`, 'df -h', 'sudo du -h /var', 'sudo ls -lh /var/log/camera', 'sudo rm /var/log/camera/debug.log')]);
  assert.equal(run.step, 5);
});

test('lesson14: freeing the room first does not leave the learner stuck', () => {
  const run = disk();
  play(run, con('sudo truncate -s 0 /var/log/camera/debug.log'));
  assert.equal(run.step, 5);
});

test('lesson14: deleting the photos is not enough, and debug must really be off', () => {
  const run = disk();
  play(run, [...con(`echo ${run.vars.note} > note.txt`, 'df -h', 'sudo du -h /var', 'sudo ls -lh /var/log/camera', 'sudo rm /var/backups/photos.tar.gz')]);
  assert.equal(run.step, 4);
  play(run, con('sudo truncate -s 0 /var/log/camera/debug.log'));
  assert.equal(run.step, 5);
  run.world.server.fs.write('/etc/camera.conf', '# level=info\nlevel=debug\n', { name: 'root', groups: ['root'] });
  play(run, con('true'));
  assert.equal(run.step, 5);
});

test('lesson14: freeing a few bytes does not skip the looking', () => {
  for (const line of ['sudo rm /etc/hostname', 'sudo rm /var/backups/photos.tar.gz']) {
    const run = disk();
    play(run, con(line));
    assert.equal(run.step, 1, line);
  }
});

test('lesson14: a failed save in the editor counts as seeing the full disk', () => {
  const run = disk();
  run.world.run('console', 'nano note.txt');
  assert.match(run.world.save('console', '/home/learner/note.txt', 'x\n').out, /No space left/);
  run.after();
  assert.equal(run.step, 1);
});

test('lesson14: du from inside /var and a comment after the level are accepted', () => {
  const run = disk();
  play(run, con(`echo ${run.vars.note} > note.txt`, 'df -h /', 'cd /var', 'sudo du -h'));
  assert.equal(run.step, 3);
  play(run, con('sudo truncate -s 0 /var/log/camera/debug.log'));
  run.world.server.fs.write('/etc/camera.conf', 'level=info # quieter\n', { name: 'root', groups: ['root'] });
  play(run, con('true'));
  assert.equal(run.step, 6);
});

const wall = () => new LessonRun(LESSONS[14], { seed: 7 });
const look = v => [...con('sudo ufw status', 'sudo ss -tlnp'), ['answer', String(v.old[0])]];
const tidy = v => con(...v.old.map(port => `sudo ufw delete allow ${port}`));

test('lesson15: deleting SSH before adding the laptop rule can be recovered from', () => {
  const run = wall();
  play(run, [...look(run.vars), ...tidy(run.vars), ...con('sudo ufw delete allow ssh')]);
  assert.equal(run.step, 3);
  play(run, con(`sudo ufw allow from ${run.vars.laptop} to any port 22`));
  assert.equal(run.step, 5);
});

test('lesson15: turning the firewall off or deleting a needed rule does not count as tidy', () => {
  for (const line of ['sudo ufw disable', 'sudo ufw delete allow 80']) {
    const run = wall();
    play(run, [...look(run.vars), ...con(line), ...tidy(run.vars)]);
    assert.equal(run.step, 2, line);
  }
});

test('lesson15: rules deleted by number count too', () => {
  const run = wall();
  play(run, [...look(run.vars), ...con('sudo ufw delete 4', 'y', 'sudo ufw delete 2', 'y')]);
  assert.equal(run.step, 3);
});

test('lesson9: a rule for the wrong address, or behind a deny, does not open the port', () => {
  for (const from of ['192.0.2.99', '192.0.2.20']) {
    const run = new LessonRun(LESSONS[8], { seed: 3 });
    play(run, [...lap(`curl pocket:${run.vars.port}`), ...con('sudo systemctl start nginx', 'sudo chmod 644 /var/www/html/index.html',
      `sudo ufw allow from ${from} to any port ${run.vars.port}`)]);
    assert.equal(run.step, 3, from);
  }
});

test('lesson8: allowing SSH for the wrong address does not count', () => {
  const run = new LessonRun(LESSONS[7], { seed: 3 });
  run.world.run('console', 'sudo apt install -y ufw');
  run.world.run('console', 'sudo ufw allow from 192.0.2.99 to any port 22');
  assert.ok(!allows(run.world, 22));
  run.world.run('console', 'sudo ufw allow from 192.0.2.20 to any port 22');
  assert.ok(allows(run.world, 22));
});

const narrow = v => [...look(v), ...tidy(v), ...con(`sudo ufw allow from ${v.laptop} to any port 22`, 'sudo ufw delete allow 22')];

test('lesson15: old logins and old visits prove nothing', () => {
  const run = wall();
  play(run, [...lap('curl pocket', 'ssh learner@pocket', 'yes', 'pocket'), ...narrow(run.vars)]);
  assert.equal(run.step, 5);
  play(run, lap('exit', 'ssh learner@pocket', 'pocket'));
  assert.equal(run.step, 6);
  assert.ok(!run.asking);
});

test('lesson15: the last tests only count with the firewall on', () => {
  const run = wall();
  play(run, [...narrow(run.vars), ...con('sudo ufw disable'), ...lap('ssh learner@pocket', 'yes', 'pocket', 'exit', 'curl pocket')]);
  assert.equal(run.step, 5);
});

test('lesson15: a deny in the way is not progress, and leftovers must be deleted', () => {
  const run = wall();
  play(run, [...look(run.vars), ...con(...run.vars.old.map(p => `sudo ufw deny ${p}`))]);
  assert.equal(run.step, 2);
  play(run, con(...run.vars.old.map(p => `sudo ufw delete deny ${p}`), 'sudo ufw deny 22', `sudo ufw allow from ${run.vars.laptop} to any port 22`));
  assert.equal(run.step, 3);
  play(run, con('sudo ufw delete deny 22'));
  assert.equal(run.step, 5);
});

const leaver = () => {
  const run = new LessonRun(LESSONS[15], { seed: 4 });
  const on = screen => (...lines) => lines.forEach(line => { run.world.run(screen, line); run.after(); });
  return { run, v: run.vars, con: on('console'), lap: on('laptop') };
};
const KEYS = '/home/learner/.ssh/authorized_keys';
const edit = ({ run, con }, text) => {
  con('nano .ssh/authorized_keys');
  run.world.save('console', KEYS, text);
  run.after();
};
const toKeys = l => {
  const { run, v, con } = l;
  con(`id ${v.name}`);
  run.answer('sudo');
  con(`sudo passwd -l ${v.name}`, `sudo tar -czf ${v.name}.tar.gz /home/${v.name}`, `sudo crontab -u ${v.name} -r`, `sudo deluser --remove-home ${v.name}`);
};

test('lesson16: deleting the account early still lets the files be packed', () => {
  const { run, v, con } = leaver();
  con(`sudo deluser ${v.name}`);
  run.answer('sudo');
  assert.equal(run.step, 2);
  con(`sudo tar -czf ${v.name}.tar.gz /home/${v.name}`);
  assert.equal(run.step, 4, 'the jobs went with the account');
  con(`sudo rm -r /home/${v.name}`);
  assert.equal(run.step, 5);
});

test('lesson16: files removed without a copy do not count, and the hint says how to go on', () => {
  const { run, v, con } = leaver();
  con(`sudo deluser --remove-home ${v.name}`);
  run.answer('sudo');
  assert.equal(run.step, 2);
  assert.match(run.hint(), /Start over/);
});

test('lesson16: removing every key, your own too, is not finished', () => {
  const l = leaver();
  toKeys(l);
  l.con('cat .ssh/authorized_keys');
  l.run.answer(l.v.name);
  edit(l, '');
  assert.equal(l.run.step, 6);
  edit(l, l.v.mine + '\n');
  assert.equal(l.run.step, 7);
});

test('lesson16: a login made before the key was removed proves nothing', () => {
  const l = leaver();
  toKeys(l);
  l.lap('ssh learner@pocket');
  l.con('cat .ssh/authorized_keys');
  l.run.answer(l.v.name);
  edit(l, l.v.mine + '\n');
  assert.equal(l.run.step, 7);
  l.lap('exit', 'ssh learner@pocket');
  assert.ok(l.run.asking);
});

test('lesson16: the leaver\'s key really does open your account until it is removed', () => {
  const l = leaver();
  const keys = l.run.world.server.fs.read(KEYS, { name: 'root', groups: ['root'] });
  assert.match(keys, new RegExp(`${l.v.name}@oldphone`));
  assert.ok(keys.includes(l.v.mine));
});

const toRemove = () => {
  const l = leaver();
  toKeys(l);
  l.con('cat .ssh/authorized_keys');
  l.run.answer(l.v.name);
  return l;
};

test('lesson16: a new laptop key counts as your own', () => {
  const l = toRemove();
  edit(l, '');
  l.lap('ssh-keygen', 'y', '', '', 'ssh-copy-id learner@pocket', 'pocket');
  assert.equal(l.run.step, 7);
});

test('lesson16: taking only the name off their key leaves it working', () => {
  const l = toRemove();
  edit(l, `${l.v.mine}\n${l.v.theirs.replace(` ${l.v.name}@oldphone`, '')}\n`);
  assert.equal(l.run.step, 6);
});

test('lesson16: groups and userdel count, and the last question fits a skipped lock', () => {
  const { run, v, con } = leaver();
  con(`groups ${v.name}`);
  assert.ok(run.asking);
  assert.doesNotMatch(LESSONS[15].steps.at(-1).question.ask(v), /You had locked/);
});

const backup = () => {
  const run = new LessonRun(LESSONS[16], { seed: 4 });
  const on = screen => (...lines) => lines.forEach(line => { run.world.run(screen, line); run.after(); });
  return { run, v: run.vars, con: on('console'), lap: on('laptop') };
};

test('lesson17: deleting before copying does not count, and the hint says how to go on', () => {
  const { run, v, con } = backup();
  con(`tar -czf ${v.archive} ${v.dir}`, `sha256sum ${v.archive} > ${v.sums}`, `rm -r ${v.dir}`, `rm ${v.archive}`);
  assert.equal(run.step, 2);
  assert.match(run.hint(), /Start over/);
});

test('lesson17: a copy on the server itself is not a copy on another machine', () => {
  const { run, v, con } = backup();
  con(`tar -czf ${v.archive} ${v.dir}`, `sha256sum ${v.archive} > ${v.sums}`, `cp ${v.archive} /tmp`);
  assert.equal(run.step, 2);
});

test('lesson17: keeping the archive on the server is not the disaster', () => {
  const { run, v, con, lap } = backup();
  con(`tar -czf ${v.archive} ${v.dir}`, `sha256sum ${v.archive} > ${v.sums}`);
  lap(`scp learner@pocket:${v.archive} learner@pocket:${v.sums} .`, `sha256sum -c ${v.sums}`);
  assert.equal(run.step, 4);
  con(`rm -r ${v.dir}`);
  assert.equal(run.step, 4);
  con(`rm ${v.archive}`);
  assert.equal(run.step, 5);
});

const packedUp = () => {
  const l = backup();
  l.con(`tar -czf ${l.v.archive} ${l.v.dir}`);
  return l;
};

test('lesson17: a fingerprint that names a full path will not check elsewhere, so it does not count', () => {
  const { run, v, con } = packedUp();
  con(`sha256sum /home/learner/${v.archive} > ${v.sums}`);
  assert.equal(run.step, 1);
  con(`sha256sum ${v.archive} > ${v.sums}`);
  assert.equal(run.step, 2);
});

test('lesson17: only a real check counts, and copies may live in a folder', () => {
  const { run, v, con, lap } = packedUp();
  con(`sha256sum ${v.archive} > ${v.sums}`);
  lap('mkdir backups', `scp learner@pocket:${v.archive} learner@pocket:${v.sums} backups/`, 'cd backups');
  assert.equal(run.step, 3);
  lap(`sha256sum ${v.archive}`);
  assert.equal(run.step, 3);
  lap(`sha256sum -c ${v.sums}`);
  assert.equal(run.step, 4);
  con(`rm -r ${v.dir}`, `rm ${v.archive}`);
  lap(`scp ${v.archive} learner@pocket:`);
  con(`tar -xzf ${v.archive}`);
  assert.ok(run.asking);
});

const watch = () => {
  const run = new LessonRun(LESSONS[17], { seed: 4 });
  const con = (...lines) => lines.forEach(line => { run.world.run('console', line); run.after(); });
  return { run, v: run.vars, con };
};
const CRONTAB = '/var/spool/cron/crontabs/learner';
const schedule = ({ run, con }, text) => {
  con('crontab -e');
  run.world.save('console', CRONTAB, text);
  run.after();
};
const stopped = l => {
  l.con('uptime', 'ps aux');
  l.run.answer(String(l.v.pid));
  l.con(`kill ${l.v.pid}`, `kill -9 ${l.v.pid}`);
};

test('lesson18: removing the whole schedule loses the backup job and does not count', () => {
  const l = watch();
  stopped(l);
  l.con('crontab -r');
  assert.equal(l.run.step, 4);
  schedule(l, l.v.keep + '\n');
  assert.equal(l.run.step, 5);
});

test('lesson18: commenting the job out counts as taking it off', () => {
  const l = watch();
  stopped(l);
  schedule(l, `# * * * * * ${l.v.script}\n${l.v.keep}\n`);
  assert.equal(l.run.step, 5);
});

test('lesson18: forcing it straight away is not a dead end', () => {
  const l = watch();
  l.con('top');
  l.run.answer(String(l.v.pid));
  assert.equal(l.run.step, 2);
  l.con('pkill -9 make-thumbnails');
  assert.equal(l.run.step, 4);
});

test('lesson18: a stopped web server has to be started again before it counts', () => {
  const l = watch();
  stopped(l);
  schedule(l, l.v.keep + '\n');
  l.con('free -h', 'sudo systemctl stop nginx', 'curl localhost');
  assert.equal(l.run.step, 6);
  l.con('sudo systemctl start nginx', 'curl localhost');
  assert.ok(l.run.asking);
});

test('lesson18: a reboot does not get rid of a scheduled program', () => {
  const l = watch();
  l.con('sudo reboot');
  const now = l.run.world.server.procs.find(p => p.name === 'make-thumbnails');
  assert.ok(now && now.pid !== l.v.pid);
  l.con('uptime', 'ps aux');
  assert.ok(l.run.answer(String(now.pid)));
  l.con(`kill ${now.pid}`);
  assert.equal(l.run.step, 3);
});

test('lesson18: forcing it before naming it does not strand the question', () => {
  const l = watch();
  l.con('uptime');
  l.con('pkill -9 make-thumbnails');
  assert.ok(!l.run.asking);
  assert.equal(l.run.step, 4);
  const early = watch();
  early.con('top');
  assert.ok(early.run.asking);
  early.con('pkill -9 make-thumbnails');
  assert.equal(early.run.step, 4);
});

test('lesson18: looks taken before the fix, or from the laptop, do not count', () => {
  const l = watch();
  l.con('free -h', 'curl localhost');
  stopped(l);
  schedule(l, l.v.keep + '\n');
  assert.equal(l.run.step, 5);
  l.run.world.run('laptop', 'free -h');
  l.run.after();
  assert.equal(l.run.step, 5);
  const fresh = watch();
  fresh.run.world.run('laptop', 'uptime');
  fresh.run.after();
  assert.equal(fresh.run.step, 0);
});

test('lesson18: stopping some other program is not asking the runaway to stop', () => {
  const l = watch();
  l.con('uptime', 'ps aux');
  l.run.answer(String(l.v.pid));
  l.con('sudo pkill nginx', 'pkill bash');
  assert.equal(l.run.step, 2);
});

const crashed = () => {
  const run = new LessonRun(LESSONS[18], { seed: 4 });
  const con = (...lines) => lines.forEach(line => { run.world.run('console', line); run.after(); });
  const save = text => {
    con('sudo systemctl edit nginx');
    run.world.save('console', '/etc/systemd/system/nginx.service.d/override.conf', text);
    run.after();
  };
  const pid = () => Number(run.world.run('console', 'pgrep nginx').out);
  return { run, v: run.vars, con, save, pid };
};

test('lesson19: it starts with the site down and the reason in the log', () => {
  const { run, v } = crashed();
  assert.notEqual(run.world.run('console', 'curl localhost').exit, 0);
  assert.match(run.world.run('console', 'journalctl -u nginx').out, /SEGV/);
  assert.ok(v.message);
});

test('lesson19: stopping and starting by hand is not the automatic restart', () => {
  const l = crashed();
  l.con('systemctl status nginx', 'sudo systemctl start nginx');
  l.save('[Service]\nRestart=on-failure\n');
  l.con('systemctl show -p Restart nginx');
  assert.equal(l.run.step, 4);
  l.con(`sudo kill ${l.pid()}`, 'sudo systemctl start nginx');
  assert.equal(l.run.step, 4);
  l.con(`sudo kill -9 ${l.pid()}`);
  assert.equal(l.run.step, 5);
});

test('lesson19: a page fetched before the crash does not prove it came back', () => {
  const l = crashed();
  l.con('systemctl status nginx', 'sudo systemctl start nginx', 'curl localhost');
  l.save('[Service]\nRestart=on-failure\n');
  l.con('systemctl cat nginx', `sudo kill -9 ${l.pid()}`);
  assert.equal(l.run.step, 5);
  l.con('curl localhost');
  assert.ok(l.run.asking);
});

test('lesson19: removing the web server does not break the lesson', () => {
  const l = crashed();
  l.con('sudo systemctl start nginx', 'sudo apt remove -y nginx', 'curl localhost');
  assert.equal(l.run.step, 2);
  l.con('sudo apt install -y nginx');
  l.save('[Service]\nRestart=on-failure\n');
  assert.equal(l.run.step, 3);
});

test('lesson19: a look taken before the change does not check it, and sudo curl counts', () => {
  const l = crashed();
  l.con('systemctl cat nginx', 'sudo systemctl start nginx');
  l.save('[Service]\nRestart=on-failure\n');
  assert.equal(l.run.step, 3);
  l.con('systemctl show -p Restart nginx', `sudo kill -9 ${l.pid()}`, 'sudo curl localhost');
  assert.ok(l.run.asking);
});

test('lesson19: any way of reading the status or log counts as looking', () => {
  for (const form of ['journalctl -xeu nginx', 'journalctl --unit=nginx', 'journalctl -u nginx.service --no-pager',
    'systemctl status nginx.service', 'systemctl status --no-pager nginx']) {
    const l = crashed();
    l.con(form);
    assert.equal(l.run.step, 1, form);
  }
});
