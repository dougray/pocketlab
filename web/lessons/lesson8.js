// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, PEOPLE, WORDS, account, allows, choice, content, prepare, ran } from './checks.js';

export default {
  id: 'lesson8',
  title: 'Serving a page, securely',
  screen: 'console',
  setup(world, pick) {
    const v = { name: pick(PEOPLE), password: `${pick(WORDS)}-${pick(WORDS)}`, message: `Hello from the ${pick(WORDS)} server` };
    account(world, v.name, v.password);
    prepare(world, ['sudo apt update', 'sudo apt install -y openssh-server']);
    return v;
  },
  steps: [
    {
      task: v => `Install the web server nginx, then change its page (/var/www/html/index.html) so it says: ${v.message}`,
      hint: () => 'Install with apt. Then edit the page with nano; the file belongs to root, so use sudo.',
      why: 'The page is just a file. sudo is needed because it does not belong to you.',
      check: (world, v) => content(world.server, PAGE)?.includes(v.message) ?? false,
    },
    {
      task: () => 'Check the page from the server itself.',
      hint: () => 'curl, and the name a machine uses for itself.',
      why: 'Test locally first. If this fails, the network is not the problem.',
      check: (world, v) => world.log.some(e => e.machine === 'server' && /^curl\b/.test(e.line.trim()) && e.out.includes(v.message)),
    },
    {
      task: () => 'See which ports the server is listening on. A port is a numbered door where a program waits for visitors.',
      hint: () => 'The tool is ss, with the options t, l, n and p. Use sudo to see which program owns each port.',
      why: 'Every open port is a door. You should know why each one is open. 22 is SSH, 80 is the web.',
      check: world => ran(world, /^(sudo )?ss -[tlnp]+/),
    },
    {
      task: () => 'Install a firewall called ufw.',
      hint: () => 'apt again.',
      why: 'A firewall closes every door except the ones you choose.',
      check: world => world.server.installed.includes('ufw'),
    },
    {
      task: () => 'Before turning the firewall on, allow SSH through it.',
      hint: () => 'ufw takes "allow" and then the port number or the name of the service.',
      why: 'Do this first, or turning the firewall on cuts off the only way into a server with no screen.',
      check: world => allows(world, 22),
    },
    {
      task: () => 'Turn the firewall on.',
      hint: () => 'ufw has an action called "enable".',
      why: 'From now on only what you allowed can come in.',
      check: world => world.server.firewall.enabled,
    },
    {
      task: () => 'The web page works on the server, but other computers are now blocked. Let web visitors in.',
      hint: () => 'Allow the web port, 80, which ufw also calls http.',
      why: 'Open exactly what you mean to serve, and nothing else.',
      check: world => world.visit().ok,
    },
    {
      task: () => 'Visit your site from the laptop.',
      hint: () => 'From the laptop, use curl with the server\'s name (pocket).',
      why: 'This is the test that matters: what someone else sees.',
      check: (world, v) => world.log.some(e => e.machine === 'laptop' && /^curl\b/.test(e.line.trim()) && e.out.includes(v.message)),
      question: choice('Why can the page work with curl localhost but not from the laptop?', ['the laptop is slower', 'the firewall filters visitors from outside, not the server talking to itself', 'curl only works on servers'], 'b'),
    },
  ],
};
