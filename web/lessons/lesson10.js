// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, choice, content, ran } from './checks.js';

const file = '/var/spool/cron/crontabs/learner';
// the job lines, without comments or blanks
const jobs = world => (content(world.server, file) ?? '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default {
  id: 'lesson10',
  title: 'Scheduled jobs',
  screen: 'console',
  setup(world, pick) {
    const script = `/home/learner/${pick(['backup', 'cleanup', 'report', 'sync'])}.sh`;
    const { fs } = world.server;
    fs.write(script, '#!/bin/bash\necho "job ran"\n', ROOT);
    fs.chown(script, 'learner', 'learner', ROOT);
    fs.chmod(script, 0o755, ROOT);
    return { script, minute: pick([0, 15, 30, 45]), hour: pick([2, 3, 4, 5]) };
  },
  steps: [
    {
      task: () => 'Find out whether any jobs are already scheduled for your account.',
      hint: () => 'The scheduling tool is called crontab. One of its options lists your jobs.',
      why: 'cron is the clock inside Linux: it runs jobs at the times you give it. "no crontab" only means nothing is scheduled yet.',
      check: world => ran(world, /^crontab -l/, () => true),
    },
    {
      task: v => `There is a script at ${v.script}. Schedule it to run every day at ${String(v.hour).padStart(2, '0')}:${String(v.minute).padStart(2, '0')}.`,
      hint: () => 'crontab can open your list in an editor. A line is five time fields (minute, hour, day of the month, month, day of the week), then the command. A * means "every".',
      why: 'The minute comes first, then the hour, which surprises everyone at least once.',
      check: (world, v) => jobs(world).some(l => new RegExp(`^${v.minute} ${v.hour} \\* \\* \\* ${escape(v.script)}$`).test(l.replace(/\s+/g, ' '))),
    },
    {
      task: () => 'Check that cron kept it by listing your jobs again.',
      hint: () => 'Use the same option as the first step.',
      why: 'Always look again after you change a schedule. A typo here fails quietly, and you find out at 3 a.m.',
      check: (world, v) => ran(world, /^crontab -l/, e => e.out.includes(v.script)),
    },
    {
      task: () => 'Change it so the script runs every 15 minutes instead, all day.',
      hint: () => 'In a time field, */15 means "every 15th". Put it in the minute field and a * in the hour field.',
      why: 'cron looks at the clock once a minute, so one minute is the shortest gap you can ask for.',
      check: (world, v) => {
        const list = jobs(world);
        return list.length === 1 && new RegExp(`^\\*/15 \\* \\* \\* \\* ${escape(v.script)}$`).test(list[0].replace(/\s+/g, ' '));
      },
    },
    {
      task: () => 'Take every job off the schedule.',
      hint: () => 'The tool has an option that removes your whole list.',
      why: 'It removes everything at once and does not ask first. Careful admins keep a copy of the list before they do it.',
      check: world => !world.server.fs.exists(file),
      question: choice('What does 30 2 * * 1 mean?', ['every 30 minutes, on the 2nd', 'every Monday at 02:30', 'every day at 1:30'], 'b'),
    },
  ],
};
