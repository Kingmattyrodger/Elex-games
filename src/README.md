# Source for Elex's games (backup)

- `sc-game.js`, `sc-style.css`: Scattered Card Book code. `cardbook-shell.html` is the page shell they go into.
- Pictures: the master copies are the files in `cardbook/img/` (build_site.py reads them from sc-imgs.json, a base64 bundle kept in the work folder; it can be rebuilt from `cardbook/img/`).
- `elamon-adventure.html`: Elamon Adventure (finished).
- `build_site.py <version>`: builds the site. `make_test.py`: makes the TEST copy at /test/cardbook/ with its own saves.
- `keeper.js`: save protection (IndexedDB copy, snapshots, backups, parent menu). Seeds: the restored saves.
- `frostbot.js`: Playwright play-through of the icebreaker quest and Frostcap Isle.
