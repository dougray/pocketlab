// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PEOPLE, WORDS, account, choice, content, prepare, ran } from './checks.js';

const remote = world => world.session('laptop').machine === 'server';
const home = world => world.screens.laptop.length === 1;
const KEY = '/home/you/.ssh/id_ed25519.pub';
const installed = (world, v) => {
  const key = content(world.laptop, KEY);
  return Boolean(key && content(world.server, `/home/${v.name}/.ssh/authorized_keys`)?.split('\n').includes(key));
};

export default {
  id: 'lesson7',
  title: 'Logging in from another computer',
  screen: 'console',
  setup(world, pick) {
    const v = { name: pick(PEOPLE), password: `${pick(WORDS)}-${pick(WORDS)}` };
    account(world, v.name, v.password);
    prepare(world, ['sudo apt update']);
    return v;
  },
  steps: [
    {
      task: () => 'Real servers often have no screen. On the server, install the program that accepts logins over the network: openssh-server.',
      hint: () => 'Install it with apt, as you installed the web server.',
      why: 'SSH (secure shell) is how almost every Linux server is managed.',
      check: world => world.server.installed.includes('openssh-server'),
    },
    {
      task: v => `Switch to the laptop and log in to the server as ${v.name}. The password is ${v.password}. The server is called pocket.`,
      hint: () => 'The command is ssh, then the user, an @ sign and the server name. The first time, type yes to accept the server.',
      why: 'The first-time question protects you: if the server\'s fingerprint (its ID) changes later, it may not be the server you think it is.',
      check: world => remote(world),
    },
    {
      task: () => 'You are on the server now; the prompt shows it. Log out and return to the laptop.',
      hint: () => 'The same word you use to leave any login.',
      why: 'Always check the prompt before typing: it says which machine you are about to change.',
      check: world => home(world),
    },
    {
      task: () => 'On the laptop, make a key pair. A key is safer than a password. When it asks for a passphrase (a password for the key), just press Enter.',
      hint: () => 'The program is named after SSH, with "keygen" (key generator) after a hyphen.',
      why: 'The private half stays on your laptop. Only the public half is ever given out.',
      check: world => content(world.laptop, KEY) !== null,
    },
    {
      task: v => `Give the server your public key for ${v.name}.`,
      hint: () => 'ssh-copy-id takes the same user@server you log in with.',
      why: 'The server now knows your public key, and will accept the matching private one.',
      check: installed,
    },
    {
      task: () => 'Log in again. This time there should be no password.',
      hint: () => 'The same login command as before.',
      why: 'Your key proved who you are.',
      check: (world, v) => installed(world, v) && remote(world),
    },
    {
      task: () => 'Now that your key works, stop the server accepting passwords at all: set PasswordAuthentication to no in /etc/ssh/sshd_config, then restart the ssh service.',
      hint: () => 'Open the file with nano and sudo, change yes to no, save, then use systemctl to "restart" ssh.',
      why: 'Password guessing is how servers on the internet are most often broken into. Test the key first, then turn passwords off.',
      check: world => world.server.services.ssh?.passwords === false && world.server.services.ssh.active,
      question: choice('Someone without your key tries to log in. What happens?', ['they are asked for a password', 'they are refused', 'they get in as a guest'], 'b'),
    },
  ],
};
