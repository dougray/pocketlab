// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, ROOT, WORDS, choice, prepare, ran } from './checks.js';
import { reaches } from '../sim/commands/net.js';

const LEFTOVERS = [[21, 23], [23, 8080], [21, 3306], [3306, 8080]];

const rules = world => world.server.firewall.rules;
const open = (world, port) => reaches(world.server, port, world.laptop.address);
// web and SSH still work from the laptop, with the firewall on
const working = world => world.server.firewall.enabled && open(world, 80) && open(world, 22);
const tidied = (world, v) => working(world) && !rules(world).some(r => v.old.includes(r.port) && r.action === 'allow');
const narrowed = world => working(world)
  && !rules(world).some(r => r.port === 22 && !r.from && r.action === 'allow')
  && rules(world).some(r => r.port === 22 && r.from === world.laptop.address && r.action === 'allow');

export default {
  id: 'lesson15',
  title: 'Tidying the firewall',
  screen: 'console',
  setup(world, pick) {
    const v = { old: pick(LEFTOVERS), message: `The ${pick(WORDS)} museum is open`, laptop: world.laptop.address };
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx openssh-server ufw']);
    world.server.fs.write(PAGE, `<h1>${v.message}</h1>\n`, ROOT);
    prepare(world, ['sudo ufw allow ssh', `sudo ufw allow ${v.old[0]}`, 'sudo ufw allow http', `sudo ufw allow ${v.old[1]}`, 'sudo ufw enable', 'y']);
    return v;
  },
  steps: [
    {
      task: () => 'Someone else set up this server\'s firewall, and you have taken it over. Start by reading its rules.',
      hint: () => 'ufw has an action called "status". The firewall needs sudo.',
      why: 'Each rule is a door somebody opened. ufw refuses everything that has no rule.',
      check: (world, v) => ran(world, /^sudo\s+ufw\s+status\b/) || tidied(world, v),
    },
    {
      task: () => 'Now see which ports a program is really listening on, and compare the two lists.',
      hint: () => 'ss, with the options t, l, n and p. Use sudo to see the program names.',
      why: 'A rule with no program behind it is a door left open for whatever is installed next.',
      check: (world, v) => ran(world, /^(sudo\s+)?ss\s+-[tlnp]+/) || tidied(world, v),
      question: {
        ask: () => 'Name one port the firewall allows but nothing is listening on. (type the number)',
        accept: (answer, v) => v.old.includes(Number(answer)),
      },
    },
    {
      task: () => 'Remove the rules for every port that nothing listens on. Keep SSH and the web open.',
      hint: () => 'ufw can "delete" a rule: say delete, then the rule as it was made (allow and the port).',
      why: 'Open only what you mean to serve. Check the status again to see what is left.',
      check: tidied,
    },
    {
      task: v => `SSH is open to anyone who can reach the server. First add a rule that lets your laptop (address ${v.laptop}) use port 22.`,
      hint: v => `The rule reads: allow from ${v.laptop} to any port 22.`,
      why: 'Add the new way in before removing the old one, or you can lock yourself out.',
      check: world => rules(world).some(r => r.port === 22 && r.from === world.laptop.address && r.action === 'allow'),
    },
    {
      task: () => 'Now remove the older rule that lets everyone use SSH.',
      hint: () => 'Delete it the same way you deleted the others. It was made with the name ssh, which means port 22.',
      why: 'Only your laptop can now try to log in. Real admins often do this with their own network\'s addresses.',
      check: narrowed,
    },
    {
      task: () => 'Check you still have your way in: switch to the laptop and log in over SSH as learner. The password is pocket.',
      hint: () => 'ssh, then the user, an @ sign and the server name, pocket. The first time, type yes.',
      why: 'Test a firewall change at once, while you can still reach the server\'s own screen to fix it.',
      check: world => world.session('laptop').machine === 'server',
    },
    {
      task: () => 'Log out, and from the laptop fetch the web page too.',
      hint: () => 'First the word that leaves a login, then curl and the server name.',
      why: 'Both things you meant to serve still work, and nothing else is open.',
      check: (world, v) => world.log.some(e => e.machine === 'laptop' && /^curl\b/.test(e.line.trim()) && e.out.includes(v.message)),
      question: choice('What should a firewall do with a connection no rule mentions?', ['let it in', 'refuse it', 'ask the visitor for a password'], 'b'),
    },
  ],
};
