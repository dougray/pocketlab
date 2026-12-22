// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, choice, prepare, ran } from './checks.js';
import { writeLog } from '../sim/commands/services.js';

const ACCESS = '/var/log/nginx/access.log';

export default {
  id: 'lesson12',
  title: 'Reading logs',
  screen: 'console',
  setup(world, pick) {
    const v = { typo: pick(['80x', '8o', 'eighty', 'http']), missing: pick(['menu.html', 'prices.html', 'contact.html', 'photos.html']) };
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx']);
    const { fs } = world.server;
    fs.write('/etc/nginx/nginx.conf', `server {\n  listen ${v.typo};\n  root /var/www/html;\n}\n`, ROOT);
    const visit = (time, page, code) => `192.0.2.${pick([20, 31, 47])} ${time} "GET /${page}" ${code}`;
    for (const line of [
      visit('09:02', 'index.html', 200), visit('09:05', 'about.html', 200), visit('09:11', v.missing, 404),
      visit('09:14', 'index.html', 200), visit('09:20', 'hours.html', 200), visit('09:31', v.missing, 404),
      visit('09:38', 'about.html', 200), visit('09:44', 'index.html', 200),
    ]) writeLog(world.server, 'access.log', line);
    prepare(world, ['sudo systemctl restart nginx']);
    return v;
  },
  steps: [
    {
      task: () => 'The website on this server is down. Find out what state the web server (nginx) is in.',
      hint: () => 'Ask systemctl for its status.',
      why: '"failed" means it tried to start and could not. Something is wrong, and the logs will say what.',
      check: world => ran(world, /^(sudo )?systemctl status nginx/, () => true),
    },
    {
      task: () => 'The web server writes its complaints in /var/log/nginx/error.log. Read the end of that file.',
      hint: () => 'tail shows the last lines of a file. Log files are protected, so put sudo in front.',
      why: 'Read the message slowly. It names what is wrong, the file, and after the colon, the line number.',
      check: world => ran(world, /^(sudo )?((tail|head|cat|grep) .*error\.log|journalctl -u nginx)/, e => e.out.includes('[emerg]')),
    },
    {
      task: () => 'Fix what the log complains about, then get the web server running.',
      hint: () => 'Edit the file the message names (you need sudo). A web server normally listens on port 80. Then start the service.',
      why: 'Fix the cause, not the symptom: starting it again without the fix would only fail again.',
      check: world => Boolean(world.server.services.nginx?.active),
    },
    {
      task: () => `A visitor says a page is missing. Every request is written in ${ACCESS}. Show only the lines where the answer was 404, which means "not found".`,
      hint: () => 'grep shows the lines of a file that contain a word or number. Give it what to look for, then the file. This log is protected too.',
      why: 'A log can be thousands of lines long. Searching it beats reading it.',
      check: (world, v) => ran(world, /^(sudo )?grep .*access\.log/, e => e.out.includes(v.missing) && !e.out.includes(' 200')),
      question: {
        ask: () => 'Which page could not be found? (type its name)',
        accept: (answer, v) => answer.replace(/^\//, '') === v.missing,
      },
    },
    {
      task: () => 'The newest entries are at the bottom. Show only the last three lines of the visitors\' log.',
      hint: () => 'tail again. The option -n says how many lines.',
      why: 'When something has just gone wrong, the last few lines are where to look.',
      check: world => ran(world, /^(sudo\s+)?tail\b.*access\.log/, e => e.exit === 0 && e.out.split('\n').length === 3),
      question: choice('A service will not start. What do you do first?', ['reinstall it', 'read its log', 'keep starting it'], 'b'),
    },
  ],
};
