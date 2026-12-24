// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, ROOT, WORDS, choice, prepare, ran } from './checks.js';
import { mainPid, policy } from '../sim/commands/services.js';

const web = world => world.server.services.nginx;
const up = world => Boolean(web(world)?.active);
const comesBack = world => Boolean(web(world)) && ['on-failure', 'always'].includes(policy(world.server, 'nginx'));
// what can stop the web server, and what can change what systemd believes
const STOPS = /^(sudo\s+)?(kill|pkill|reboot|apt(-get)?\s|systemctl\s+(stop|start|restart|reboot|kill))\b/;
const RELOADS = /^(save\b|(sudo\s+)?systemctl\s+daemon-reload)/;
const proved = world => comesBack(world) && up(world) && (web(world).autoRestarts ?? 0) > 0;
// only what was done on the server counts
const did = (world, pattern, test = e => e.exit === 0) => ran(world, pattern, e => e.machine === 'server' && test(e));
// the same, but only since the last line matching "changed"
function since(world, changed, pattern, test) {
  const last = world.log.map(e => changed.test(e.line.trim())).lastIndexOf(true);
  return did({ log: world.log.slice(last + 1) }, pattern, test);
}

export default {
  id: 'lesson19',
  title: 'Getting back up by itself',
  screen: 'console',
  setup(world, pick) {
    const v = { message: `The ${pick(WORDS)} library is open` };
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx']);
    world.server.fs.write(PAGE, `<h1>${v.message}</h1>\n`, ROOT);
    // overnight, a bug crashed it
    const service = web(world);
    Object.assign(service, { active: false, failed: true });
    service.log.push('nginx.service: Main process exited, code=dumped, status=11/SEGV', "nginx.service: Failed with result 'core-dump'.");
    // the number its main process will have once the learner starts it
    v.pid = mainPid(world.server, 'nginx') + 7;
    return v;
  },
  steps: [
    {
      task: () => 'Visitors say your web page has been gone since last night. Find out what happened to the web server, nginx.',
      hint: () => 'Ask systemctl for its status. journalctl with -u shows its log.',
      why: 'SEGV means the program crashed. It stayed down all night because nothing was told to start it again.',
      check: (world, v) => up(world) || did(world, /^(sudo\s+)?(systemctl\s+(--no-pager\s+)?status|journalctl)\b.*nginx/, () => true),
    },
    {
      task: () => 'Get the site back first. Start the web server.',
      hint: () => 'systemctl has an action called start. Changing services needs sudo.',
      why: 'Fix what people can see first, then stop it happening again.',
      check: up,
    },
    {
      task: () => 'Now tell systemd to start nginx again whenever it fails. Edit its settings, and under a line reading [Service] add: Restart=on-failure',
      hint: () => 'systemctl has an action called edit, followed by the service name. It needs sudo. Type the two lines and save. Nothing changed? journalctl -u nginx says what systemd could not read.',
      why: 'edit writes a small file of your own under /etc and leaves the original alone, so an upgrade will not undo your change.',
      check: world => comesBack(world) && up(world),
    },
    {
      task: () => 'Check systemd has really taken the setting in.',
      hint: () => 'systemctl cat shows a service\'s files, yours included. Or ask it to show -p Restart.',
      why: 'A file with a typing mistake is quietly ignored, so look at what systemd believes. After editing a file by hand, run systemctl daemon-reload.',
      check: world => comesBack(world) && (since(world, RELOADS, /^(sudo\s+)?systemctl\s+(cat|show)\b.*nginx/) || proved(world)),
    },
    {
      task: () => 'Now prove it. Crash the web server yourself: force its main process to stop.',
      hint: () => 'The status shows the Main PID. kill with -9 stops a program without letting it tidy up, which looks like a crash.',
      why: 'systemd saw it die and started it again, with a new PID. A recovery you have never tested is only a hope.',
      check: proved,
    },
    {
      task: () => 'Fetch your web page to check visitors can see it again.',
      hint: () => 'curl, then the name localhost.',
      why: 'It came back by itself. Still read the log afterwards: restarting hides a crash, it does not fix the cause.',
      check: (world, v) => proved(world) && since(world, STOPS, /^(sudo\s+)?curl\b/, e => e.exit === 0 && e.out.includes(v.message)),
      question: choice('With Restart=on-failure, when does systemd leave nginx stopped?', ['after you stop it with systemctl', 'after it crashes', 'after it is killed with -9'], 'a'),
    },
  ],
};
