// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { choice, prepare, ran } from './checks.js';

const nginx = world => world.server.services.nginx;

export default {
  id: 'lesson6',
  title: 'Services',
  screen: 'console',
  setup(world) {
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx', 'sudo systemctl disable --now nginx']);
    return {};
  },
  steps: [
    {
      task: () => 'A web server (nginx) is installed. Find out whether it is running.',
      hint: () => 'systemctl manages services. Ask it for the "status" of nginx.',
      why: 'A service is a program that runs in the background. "inactive (dead)" means it is not running.',
      check: world => ran(world, /^(sudo )?systemctl status nginx/, () => true),
    },
    {
      task: () => 'Start it.',
      hint: () => 'Same tool, with the action that means start. Changing services needs sudo.',
      why: 'start runs it now.',
      check: world => nginx(world).active,
    },
    {
      task: () => 'Make it start by itself whenever the server boots.',
      hint: () => 'The action is "enable".',
      why: 'enable is about the next boot, not about now.',
      check: world => nginx(world).enabled,
    },
    {
      task: () => 'Stop it again.',
      hint: () => 'The action is the opposite of start.',
      why: 'Stopping does not disable it: it would still come back after a reboot.',
      check: world => !nginx(world).active,
    },
    {
      task: () => 'Read what the service has written in its log.',
      hint: () => 'journalctl reads logs; -u picks the unit (service) to read.',
      why: 'When something will not start, the log usually says why. Look there first.',
      check: world => ran(world, /^(sudo )?journalctl -u nginx/),
    },
    {
      task: () => 'Leave the web server running.',
      hint: () => 'As in the second step.',
      why: 'A server should be left in the state you want it to stay in.',
      check: world => nginx(world).active,
      question: choice('What is the difference between start and enable?', ['there is none', 'start runs it now; enable runs it at every boot', 'enable runs it faster'], 'b'),
    },
  ],
};
