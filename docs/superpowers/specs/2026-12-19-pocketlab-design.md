# Pocketlab design (version 1)

Date: 2026-12-19. Status: draft for dugcanlift's approval.

## Intent
Someone new to Linux finishes able to set up a basic server and understands what they did, on a phone they
already have (old iPhone or Android), with no extra hardware.

## Decided by dugcanlift
- Practise on a pretend server inside the app (a real Androx VM is a later version).
- A web app, not native apps.
- Version 1 teaches logging in to the server with SSH.
- Free and open source (AGPL-3.0-only), credited to dugcanlift. No third-party dependencies.

## Goals
- A guided path from first command to a working, reachable web server, then breaking and fixing it.
- Each step checks what the learner actually did (the server's state), not the exact text typed.
- Each step explains why, in plain language.
- Works offline after the first visit and can be added to the home screen.

## Non-goals
Real Linux, real networking, containers, clusters, accounts, a backend, teaching shell scripting.

## Anti-goals
- Copy-and-paste passes a lesson without the learner knowing why.
- The pretend server behaves unlike real Linux in a way that teaches a wrong habit.
- Anything typed or any progress leaves the phone.

## Approaches
1. **Web app (chosen):** one codebase for both kinds of phone, free to publish; feels a little less native.
2. Two native apps: double the work; iPhone distribution needs Apple's paid programme.
3. Cross-platform toolkit: ruled out by the no-dependency rule.

## My calls (not yet agreed; correct any of them)
**Audience:** an adult or teenager who has never used a terminal. English only.

**Which Linux:** commands and paths follow Debian (the base of Raspberry Pi OS), so what is learned carries over.

**Lessons (9), each a few short steps:**
1. Looking around: `pwd`, `ls`, `cd`, `cat`, `man`/`help`.
2. Files: `mkdir`, `touch`, `cp`, `mv`, `rm`, editing a file.
3. Users and `sudo`: `whoami`, `id`, `adduser`, why not work as root.
4. Permissions: `ls -l`, `chmod`, `chown`.
5. Installing software: `apt update`, `apt install nginx`.
6. Services: `systemctl status/start/enable`, `journalctl -u`.
7. Logging in from another computer: `apt install openssh-server`, `ssh user@server` from the pretend laptop,
   then key login (`ssh-keygen`, `ssh-copy-id`), turning password login off, and `exit`.
8. Serving and securing: edit the page, `curl localhost`, `ss -tlnp`, then `apt install ufw`, allow SSH **before**
   `ufw enable`, allow the web port, and visit the site from the laptop.
9. Break and fix: the server is broken three ways (stopped service, bad permissions, firewall rule); find and fix.

**Two machines:** the server and a pretend laptop on the same network. The prompt and a label always show which one
you are on. The laptop only needs `ssh`, `ssh-keygen`, `ssh-copy-id`, `curl`, a few file commands and `exit`.

**Lock-out:** enabling the firewall without allowing SSH, or turning password login off before a key works, cuts
the learner off as it would in real life. The lesson explains what happened and offers "use the server's own
screen and keyboard" to recover.

**Reachability:** a "visit from another computer" button shows what a pretend laptop on the same network gets.
`curl localhost` still works when the firewall blocks port 80, as on real Linux, so the learner sees the
difference.

**Against copy-and-paste:** tasks and hints describe what to achieve and never show the whole command; names and
values (user, file, page text) differ on each attempt; most lessons end with a short question about what was found
or why.

**Done for a learner:** completes lesson 9 without the hints.

**Pretend server:** our own model of files, users, permissions, packages, services, ports and firewall, plus a
small command interpreter. No pipes, redirects or scripting in version 1, except `echo ... >` and `>>`. An
unknown command or option says plainly "Pocketlab does not pretend that yet", never a made-up result.
A simple full-screen editor stands in for `nano`. SSH and keys are pretend: no real cryptography or network.

**Phone typing:** a row of keys (Tab, Up, `/`, `-`, `.`, `~`, `|`, `>`) above the keyboard; tab completion;
autocorrect and auto-capitalise off.

**Progress:** kept in the browser's own storage; a "start over" button per lesson. No export in version 1.
Lessons note that clearing browser data erases progress.

**Look:** terminal below, current task and hint above; light and dark; readable on a 320 px wide screen.

**Browser support:** Safari on iOS 15 and later, Chrome on Android 9 and later.

**Code:** plain HTML, CSS and JavaScript modules, no build step, no libraries, no web fonts, no analytics.
Strict Content-Security-Policy, no inline script; typed text is only ever inserted as text. The pretend server is
pure logic with no page access, behind one interface (`run(machine, line) -> output`, `state()`), so a real Androx
server can replace it later. Lessons are data: text, hints and a check against `state()` plus, where there is a question, the learner's answer.

**Publishing:** public repo `dougray/pocketlab`, GitHub Pages; also backed up to a private backup server. Nothing is pushed
until dugcanlift asks.

## CI/CD (GitHub Actions, public repo)
Workflow `ci`, on pushes and pull requests to `main`; actions from GitHub only, pinned to commit SHAs:
- **test:** unit tests for the pretend server and every lesson (a scripted correct solution passes each step;
  doing nothing does not), using the test runner built into the runner's Node.js.
- **scans:** secrets, identifier and dependency scans (our own scripts, as in Androx).
- **codeql:** JavaScript.
- **deploy:** GitHub Pages, only from `main` after the others pass.

Green means all of test, scans and codeql pass; they are required on `main`.
Manual check before release: lessons 1-9 on an iPhone simulator and an Android emulator, including offline.

## Left to the builder
File layout, command parsing internals, wording of lessons, visual details.
