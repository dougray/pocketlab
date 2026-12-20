// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, PEOPLE, ROOT, WORDS, account, allows, prepare, webCanRead } from './checks.js';

export default {
  id: 'lesson9',
  title: 'Break and fix',
  screen: 'laptop',
  setup(world, pick) {
    const v = { name: pick(PEOPLE), port: pick([8000, 8080, 8888]), message: `The ${pick(WORDS)} shop is open` };
    account(world, v.name, 'pocket');
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx openssh-server ufw']);
    const { fs } = world.server;
    fs.write('/etc/nginx/nginx.conf', `server {\n  listen ${v.port};\n  root /var/www/html;\n}\n`, ROOT);
    fs.write(PAGE, `<h1>${v.message}</h1>\n`, ROOT);
    // three faults: the service is stopped, the page is unreadable, the port is blocked
    fs.chmod(PAGE, 0o600, ROOT);
    prepare(world, ['sudo systemctl restart nginx', 'sudo systemctl stop nginx', 'sudo ufw allow ssh', `sudo ufw deny ${v.port}`, 'sudo ufw enable', 'y']);
    return v;
  },
  steps: [
    {
      task: v => `Customers say the site on port ${v.port} is down. From the laptop, try it and see.`,
      hint: () => 'curl, the server name, a colon and the port number.',
      why: 'Reproduce the problem before changing anything.',
      check: world => world.log.some(e => e.machine === 'laptop' && /^curl\b/.test(e.line.trim())),
    },
    {
      task: () => 'Something is wrong on the server. Get the web service running. (Use its own screen, or log in from the laptop as learner; the password is pocket.)',
      hint: () => 'Ask systemctl for the status of nginx, then start it.',
      why: '"Connection refused" usually means nothing is listening.',
      check: world => Boolean(world.server.services.nginx?.active),
    },
    {
      task: () => 'Make sure the web server is allowed to read the page it serves.',
      hint: () => 'Look at the page\'s permissions with the long listing. The web server is "everyone else", so it needs the read bit.',
      why: '"403 Forbidden" often means file permissions.',
      check: world => webCanRead(world.server, PAGE),
    },
    {
      task: () => 'Let visitors reach the site through the firewall.',
      hint: () => 'Ask ufw for its status, then allow the right port.',
      why: '"Connection timed out" usually means a firewall is silently dropping you.',
      check: (world, v) => allows(world, v.port) || !world.server.firewall.enabled,
    },
    {
      task: () => 'Prove it: fetch the page from the laptop once more.',
      hint: () => 'The same command you began with.',
      why: 'You found three different faults from three different symptoms. That is the job.',
      check: (world, v) => world.visit().ok && world.visit().body.includes(v.message)
        && world.log.some(e => e.machine === 'laptop' && /^curl\b/.test(e.line.trim()) && e.out.includes(v.message)),
    },
  ],
};
