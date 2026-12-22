// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { choice, ran } from './checks.js';

export default {
  id: 'lesson5',
  title: 'Installing software',
  screen: 'console',
  setup() { return {}; },
  steps: [
    {
      task: () => 'Refresh the list of software the server knows about.',
      hint: () => 'apt manages software. Its action for refreshing the list is "update", and it needs sudo.',
      why: 'update fetches the list only; it installs nothing.',
      check: world => world.server.updated,
    },
    {
      task: () => 'Install the web server called nginx.',
      hint: () => 'Use apt again with the action "install" and then the name of the software.',
      why: 'A program that runs in the background is called a service. On this kind of Linux (Debian) it is normally started as soon as you install it.',
      check: world => world.server.installed.includes('nginx'),
    },
    {
      task: () => 'Ask your own server for its web page, from the server itself.',
      hint: () => 'curl fetches an address. The server calls itself localhost.',
      why: 'localhost means "this machine". It proves the web server works before the network is involved.',
      check: world => ran(world, /^curl\b/, e => e.exit === 0 && e.out.includes('<h1>')),
      question: choice('Why refresh the list before installing?', ['so the server knows the current versions and where they are', 'to install all updates', 'to free disk space'], 'a'),
    },
  ],
};
