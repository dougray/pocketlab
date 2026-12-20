# Pocketlab

![Pocketlab](assets/logo.png)

Learn to set up a basic Linux server, on an old phone. Nine short lessons: looking around, files, users and `sudo`,
permissions, installing software, services, SSH, serving a page behind a firewall, and break-and-fix.

**Everything is pretend.** The server, the laptop, the network and SSH are simulated inside the page. There is no real
Linux, nothing is sent anywhere, and nothing can be damaged. Never type a real password.

It is a web app: open it in Safari (iOS 15 or later) or Chrome (Android), add it to the home screen, and it works
offline after the first visit. Progress stays in the browser.

A later version is meant to practise on real virtual machines run by [Androx](https://github.com/dougray/androx).

## Work on it

```bash
./test.sh                          # every test, with Node's built-in runner; nothing to install
python3 -m http.server -d web      # then open http://localhost:8000
node scripts/stamp-sw.js           # after changing anything under web/
swift scripts/make-images.swift    # macOS: remake the icons from the two images in assets/
```

## Licence

Free and open-source software under the **GNU Affero General Public License v3.0 only** (AGPL-3.0). See [LICENSE](LICENSE). Anything built from Pocketlab stays free and open source.

**The logo and app icon are not covered by the AGPL.** They are © 2026 dugcanlift, all rights reserved; a modified
version must use its own artwork. See [NOTICE](NOTICE).

## Credit

Concept and design by **dugcanlift**, including the idea of a learning app for home labs built on phone clusters. If you build on Pocketlab or its ideas, please keep the notices in `NOTICE` and credit the project (see `CITATION.cff`).
