# Switchboard

A plugin for [Pengu Loader](https://github.com/PenguLoader/PenguLoader) that puts twelve helpers for League of Legends into one menu inside the client. Press **Alt+F1** to open it.

![The menu of Switchboard](docs/menu.png)

> [!WARNING]
> Riot Games has not reviewed or approved this plugin. Changing the client and automating parts of it is at your own risk, and Riot can act against accounts that use tools it has not approved.

## What it does

**Champ select**

- **Builds & Meta** sets your runes, summoner spells and an item set, with Lolalytics (see below) also for your matchup. It also has a draft helper, a check of your pick against both teams, and a tier list for each lane.
- **Ban Blocker** keeps teammates you choose from banning.
- **ARAM No Cooldown** lets you take a champion from the bench without the client's 3-second wait.
- **Arena God Tracker** marks the champions you have already won an Arena with and counts them for the title.
- **Mode Balance Info** shows what ARAM, Arena or URF changes about the champion you point at.

**Lobby & queue**

- **Auto Accept** accepts the match for you, after a wait you choose. F2 stops it.

**After the game**

- **Auto Claimer** collects free rewards, opens chests you have keys for, and buys shop items that cost 1 Blue Essence. It never disenchants, never spends RP, and leaves real choices to you.
- **Penalty UI Suppression** hides the pop-ups about your penalties. The penalties themselves stay.

**Client & profile**

- **Settings Profiles** gives ranked, fun modes or a single champion its own sound, interface or keybinds, and puts yours back after the game.
- **Custom Online Status** keeps the status you choose: Online, Away, Do Not Disturb, Mobile or Offline.
- **Profile Tweaks** changes the background, banner, border and tokens on your profile.
- **Social Panel Tweaks** shows which queue your friends are in and how long their game has been going, marks friends who are together, invites a whole folder, and folds the friends list away.

Builds & Meta and Penalty UI Suppression are on from the start. Everything else waits until you switch it on.

## Install

1. Install [Pengu Loader](https://github.com/PenguLoader/PenguLoader).
2. Download the ZIP of the [latest release](../../releases/latest), unzip it and move the folder `switchboard` into Pengu Loader's `plugins` folder.
3. Restart the League client and press **Alt+F1**.

To update, replace that folder with the new one. Your settings stay.

Builds & Meta works right away with data from op.gg. If you want the full builds from Lolalytics, matchups included, install [Node.js](https://nodejs.org) and run `install-bridge.cmd` in the folder `switchboard/bridge`. It puts a small helper on your PC that starts with Windows; `uninstall-bridge.cmd` removes it again.

## Good to know

- Builds & Meta uses one rune page of its own. If all your pages are taken, it overwrites one of yours. You can switch the automatic runes, spells and item sets off one by one.
- Champions, runes and skins are shown in English, whatever language your client has.
- After a League patch, open **Settings → Run self-test**. It checks whether the client still has everything the hub uses.
- The hub talks to your own client, and reads builds from op.gg and Lolalytics, names from CommunityDragon and balance numbers from the League of Legends Wiki. On its own it never sends them your name or account.

## For developers

You need Node.js 22 or newer, and Chrome or Edge for the simulations. There is nothing to install from npm.

| Command | What it does |
|---|---|
| `npm test` | Tests the rules of every module |
| `npm run sim` | Runs the real hub in a headless browser with a made-up League client |
| `npm run deploy` | Copies the plugin into Pengu Loader (`PENGU_DIR` if it is not in Program Files) |
| `npm run pack` | Makes the ZIP of a release |
| `npm run routes` | Updates the list for the self-test after a change |
| `npm run picture` | Takes the picture of the menu at the top of this page |

`plugin/core` is the hub itself: menu, settings, access to the client. `plugin/modules` holds one file per helper, with its rules in a file of their own next to it.

## Credits

Made by Gokurotto35, with [Claude](https://claude.com), Anthropic's AI, as co-author.

## Legal

Switchboard is a fan project by Gokurotto35. Riot Games does not endorse it, and nothing in it speaks for them. League of Legends and Riot Games are trademarks of Riot Games, Inc.

There is no licence yet. You can read the code; please ask before you use it in something of your own.
