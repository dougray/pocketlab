// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, ROOT, WORDS, choice, content, prepare, ran } from './checks.js';

const CRONTAB = '/var/spool/cron/crontabs/learner';
const NAME = 'make-thumbnails';

const runaways = world => (world.server.procs ?? []).filter(p => p.name === NAME);
const gone = world => !runaways(world).length;
// only what was done on the server counts
const did = (world, pattern, test = e => e.exit === 0) => ran(world, pattern, e => e.machine === 'server' && test(e));
// the same, but only since the last thing that could have changed what is running
function since(world, pattern, test) {
  const changed = /^((sudo\s+)?(kill|pkill|reboot|systemctl\s+(stop|start|restart|reload|reboot)|crontab\s.*-r)\b|save\b)/;
  const last = world.log.map(e => changed.test(e.line.trim())).lastIndexOf(true);
  return did({ log: world.log.slice(last + 1) }, pattern, test);
}
// the schedule's real lines, without comments
const jobs = world => (content(world.server, CRONTAB) ?? '').split('\n').filter(line => !line.trim().startsWith('#'));
const unscheduled = (world, v) => !jobs(world).some(line => line.includes(v.script)) && jobs(world).some(line => line.includes('/home/learner/backup.sh'));
const settled = (world, v) => gone(world, v) && unscheduled(world, v);

export default {
  id: 'lesson18',
  title: 'What is running?',
  screen: 'console',
  setup(world, pick) {
    const v = {
      pid: pick([2417, 3188, 4021, 5390]),
      script: `/home/learner/${NAME}.sh`,
      keep: '0 2 * * * /home/learner/backup.sh',
      message: `The ${pick(WORDS)} gallery is open`,
    };
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx']);
    const { fs, users } = world.server;
    fs.write(PAGE, `<h1>${v.message}</h1>\n`, ROOT);
    const learner = users.actor('learner');
    fs.write(v.script, '#!/bin/sh\n# meant to run once, but never finishes, and keeps growing\ntrap "" TERM\npile=x\nwhile true; do pile="$pile$pile"; done\n', learner);
    fs.chmod(v.script, 0o755, learner);
    prepare(world, ['crontab -e']);
    world.save('console', CRONTAB, `${v.keep}\n*/5 * * * * ${v.script}\n`);
    world.server.procs = [{ pid: v.pid, user: 'learner', cpu: 97.3, mem: 38.5, name: NAME, cmd: `/bin/sh ${v.script}`, stubborn: true, job: v.script }];
    return v;
  },
  steps: [
    {
      task: () => 'The server feels slow. Start by asking how busy it is.',
      hint: () => 'One word, made of "up" and "time". Look for the load average at the end of the line.',
      why: 'Load is roughly how many programs want a processor at once. This pretend server has one (nproc tells you), so near 1 means it is full.',
      check: (world, v) => gone(world, v) || did(world, /^(sudo\s+)?(uptime|top|w)\b/),
    },
    {
      task: () => 'Now find out which program is doing it.',
      hint: () => 'ps with the letters a, u and x lists everything; top puts the busiest first.',
      why: 'Every running program has a number, its PID. That number is how you point at it.',
      check: (world, v) => gone(world, v) || did(world, /^(sudo\s+)?(ps\s+-?[aeAu]|top\b)/),
      question: {
        ask: () => 'What is the PID of the program using the most processor?',
        accept: (answer, v, world) => Number(answer) === v.pid || runaways(world).some(p => p.pid === Number(answer)),
        moot: gone,
      },
    },
    {
      task: () => 'Ask that program to stop, politely.',
      hint: () => 'The command is kill, followed by the PID.',
      why: 'A plain kill asks a program to finish and tidy up. This one is stuck and takes no notice.',
      check: (world, v) => gone(world, v) || did(world, new RegExp(`^(sudo\\s+)?(kill\\s.*\\b(${[v.pid, ...runaways(world).map(p => p.pid)].join('|')})\\b|pkill\\s.*(make|thumb))`)),
    },
    {
      task: () => 'Look again: it is still there. Now force it to stop.',
      hint: () => 'kill takes -9 before the PID. The program gets no say.',
      why: 'Forcing works, but the program cannot save or clean up. Ask first, force second.',
      check: gone,
    },
    {
      task: v => `Something started it, and will again. Take ${v.script} off your schedule, and leave the backup job alone.`,
      hint: v => `crontab with -e edits your scheduled jobs: delete the line, then save. The backup line should read: ${v.keep}`,
      why: 'Stopping a program treats the symptom. Finding what starts it fixes the cause.',
      check: settled,
    },
    {
      task: () => 'Check the memory has come back.',
      hint: () => 'The command is "free". With -h the sizes are easy to read; the column to watch is "available".',
      why: 'A runaway program often eats memory too. When memory runs out, Linux starts killing programs itself.',
      check: (world, v) => settled(world, v) && since(world, /^free\b/),
    },
    {
      task: () => 'Last, make sure what the server is for still works: fetch your web page here on the server.',
      hint: () => 'curl, then the name localhost. If nothing answers, check the web server with systemctl.',
      why: 'After fixing anything, check that the thing people actually use still works.',
      check: (world, v) => settled(world, v) && Boolean(world.server.services.nginx?.active)
        && since(world, /^curl\b/, e => e.exit === 0 && e.out.includes(v.message)),
      question: choice('What does kill do without -9?', ['asks the program to finish and tidy up', 'stops it with no chance to tidy up', 'deletes the program from the disk'], 'a'),
    },
  ],
};
