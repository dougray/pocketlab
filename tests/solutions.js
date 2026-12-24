// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// One correct run of each lesson. Entries: [screen, line], ['answer', text] or ['save', screen, path, text].
const con = (...lines) => lines.map(l => ['console', l]);
const lap = (...lines) => lines.map(l => ['laptop', l]);
const answer = text => [['answer', text]];
const PAGE = '/var/www/html/index.html';
const CRON = '/var/spool/cron/crontabs/learner';

export const solutions = {
  lesson1: v => [...con('pwd', 'ls', `cd ${v.dir}`, `cat ${v.file}`), ...answer(v.word), ...con('man ls')],
  lesson2: v => [...con(`mkdir ${v.dir}`, `echo "${v.text}" > ${v.dir}/${v.file}`, `cp ${v.dir}/${v.file} ${v.dir}/${v.copy}`,
    `mv ${v.dir}/${v.file} ${v.dir}/${v.renamed}`, `rm ${v.dir}/${v.copy}`), ...answer('no')],
  lesson3: v => [...con('whoami', `sudo adduser ${v.name}`, v.password, v.password, `sudo usermod -aG sudo ${v.name}`,
    `su ${v.name}`, v.password, 'sudo whoami', v.password, 'exit'), ...answer('b')],
  lesson4: v => [...con('ls -l', `chmod 600 ${v.secret}`, `chmod u+x ${v.script}`, `sudo chown ${v.other} ${v.secret}`, `cat ${v.secret}`), ...answer(v.other)],
  lesson5: () => [...con('sudo apt update', 'sudo apt install nginx', 'y', 'curl localhost'), ...answer('a')],
  lesson6: () => [...con('systemctl status nginx', 'sudo systemctl start nginx', 'sudo systemctl enable nginx',
    'sudo systemctl stop nginx', 'journalctl -u nginx', 'sudo systemctl start nginx'), ...answer('b')],
  lesson7: v => [...con('sudo apt install -y openssh-server'), ...lap(`ssh ${v.name}@pocket`, 'yes', v.password, 'exit',
    'ssh-keygen', '', '', `ssh-copy-id ${v.name}@pocket`, v.password, `ssh ${v.name}@pocket`,
    'sudo nano /etc/ssh/sshd_config', v.password),
    ['save', 'laptop', '/etc/ssh/sshd_config', 'Port 22\nPasswordAuthentication no\n'],
    ...lap('sudo systemctl restart ssh'), ...answer('b')],
  lesson8: v => [...con('sudo apt install -y nginx', `sudo nano ${PAGE}`), ['save', 'console', PAGE, `<h1>${v.message}</h1>\n`],
    ...con('curl localhost', 'sudo ss -tlnp', 'sudo apt install -y ufw', 'sudo ufw allow ssh', 'sudo ufw enable', 'y', 'sudo ufw allow http'),
    ...lap('curl http://pocket'), ...answer('b')],
  lesson9: v => [...lap(`curl pocket:${v.port}`), ...con('sudo systemctl start nginx', `sudo chmod 644 ${PAGE}`, `sudo ufw allow ${v.port}`),
    ...lap(`curl pocket:${v.port}`)],
  lesson10: v => [...con('crontab -l', 'crontab -e'), ['save', 'console', CRON, `${v.minute} ${v.hour} * * * ${v.script}\n`],
    ...con('crontab -l', 'crontab -e'), ['save', 'console', CRON, `*/15 * * * * ${v.script}\n`],
    ...con('crontab -r'), ...answer('b')],
  lesson11: v => [...con(`tar -czf ${v.archive} ${v.dir}`, `tar -tzf ${v.archive}`, `rm -r ${v.dir}`, `tar -xzf ${v.archive}`, `cp ${v.archive} /tmp`), ...answer('b')],
  lesson12: v => [...con('systemctl status nginx', 'sudo tail /var/log/nginx/error.log', 'sudo nano /etc/nginx/nginx.conf'),
    ['save', 'console', '/etc/nginx/nginx.conf', 'server {\n  listen 80;\n  root /var/www/html;\n}\n'],
    ...con('sudo systemctl start nginx', 'sudo grep 404 /var/log/nginx/access.log'), ...answer(v.missing),
    ...con('sudo tail -n 3 /var/log/nginx/access.log'), ...answer('b')],
  lesson13: () => [...con('sudo apt update', 'apt list --upgradable', 'cp /etc/nginx/nginx.conf nginx.conf.bak', 'sudo apt upgrade', 'y',
    'cat /var/run/reboot-required', 'sudo systemctl enable nginx', 'sudo reboot', 'curl localhost'), ...answer('b')],
  lesson14: v => [...con(`echo ${v.note} > note.txt`, 'df -h', 'sudo du -h /var', 'sudo ls -lh /var/log/camera', 'sudo truncate -s 0 /var/log/camera/debug.log', 'sudo nano /etc/camera.conf'),
    ['save', 'console', '/etc/camera.conf', 'level=info\n'], ...con(`echo ${v.note} > note.txt`), ...answer('b')],
  lesson15: v => [...con('sudo ufw status', 'sudo ss -tlnp'), ...answer(String(v.old[0])),
    ...con(`sudo ufw delete allow ${v.old[0]}`, `sudo ufw delete allow ${v.old[1]}`, `sudo ufw allow from ${v.laptop} to any port 22`, 'sudo ufw delete allow 22'),
    ...lap('ssh learner@pocket', 'yes', 'pocket', 'exit', 'curl pocket'), ...answer('b')],
  lesson16: v => [...con(`id ${v.name}`), ...answer('sudo'), ...con(`sudo passwd -l ${v.name}`, `sudo tar -czf ${v.name}.tar.gz /home/${v.name}`,
    `sudo crontab -u ${v.name} -l`, `sudo crontab -u ${v.name} -r`, `sudo deluser --remove-home ${v.name}`, 'cat .ssh/authorized_keys'),
    ...answer(v.name), ...con('nano .ssh/authorized_keys'), ['save', 'console', '/home/learner/.ssh/authorized_keys', v.mine + '\n'],
    ...lap('ssh learner@pocket'), ...answer('a')],
  lesson17: v => [...con(`tar -czf ${v.archive} ${v.dir}`, `sha256sum ${v.archive} > ${v.sums}`),
    ...lap(`scp learner@pocket:${v.archive} learner@pocket:${v.sums} .`, `sha256sum -c ${v.sums}`),
    ...con(`rm -r ${v.dir}`, `rm ${v.archive}`), ...lap(`scp ${v.archive} learner@pocket:`), ...con(`tar -xzf ${v.archive}`), ...answer('b')],
  lesson18: v => [...con('uptime', 'ps aux'), ...answer(String(v.pid)), ...con(`kill ${v.pid}`, `kill -9 ${v.pid}`, 'crontab -e'),
    ['save', 'console', CRON, v.keep + '\n'], ...con('free -h', 'curl localhost'), ...answer('a')],
  lesson19: v => [...con('systemctl status nginx', 'sudo systemctl start nginx', 'sudo systemctl edit nginx'),
    ['save', 'console', '/etc/systemd/system/nginx.service.d/override.conf', '[Service]\nRestart=on-failure\n'],
    ...con('systemctl show -p Restart nginx', `sudo kill -9 ${v.pid}`, 'curl localhost'), ...answer('a')],
};
