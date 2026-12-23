# ShroudForge

ShroudForge is a set of unofficial, browser-based tools for Enshrouded world saves, character saves, and dedicated-server configuration. There is no account or installation: choose a file, make changes, and download the result.

ShroudForge is a fan project and is not affiliated with or endorsed by Keen Games.

**Live site:** [shroud-forge.t-9.cc](https://shroud-forge.t-9.cc)

## Tools

- **[World save reset](flame-reset.html)** — Set a world's Flame Altar level to 1, empty its world knowledge, or do both. The tool checks the save structure and section checksums, then verifies the result and checks that unrelated bytes were not changed. The download gets a `_NEW` suffix.
- **[Character editor](character-editor.html)** — Change a character's name, level, and current-level XP; keep, reveal, or reset map fog. Changing the level can reset XP to 0. Other player data, character knowledge, and quests are preserved. The download ends in `_EDITED.ksd`.
- **[Server configuration](server-config.html)** — Start from the defaults or load an existing `enshrouded_server.json`, edit server and gameplay settings, then download a new configuration. The editor checks required values and warns about settings that may need attention.

The save tools reject malformed files and save layouts they do not support. Enshrouded updates may change the save format, so a file that worked with an earlier version may not be accepted.

## Use safely

1. Close the game or stop the dedicated server.
2. Back up the original save folder or configuration file.
3. Make and download the changes in ShroudForge.
4. Follow the instructions on the tool page when putting the downloaded file back. In particular, remove the added filename suffix and use the original filename where required.
5. Keep the backup until you have confirmed the game or server loads the result correctly.

Downloads do not overwrite the selected file. If a save fails validation, the tool reports an error instead of producing an edited download.

## Run locally

The site is static and has no build step or package installation. From the project directory, start a local web server:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Serve the files over HTTP rather than opening the HTML files directly, so browser modules and local assets work as expected.

The tools process selected save and configuration files in your browser; those files are not uploaded to ShroudForge. The site does request third-party processing libraries from jsDelivr. Optional Google Tag Manager analytics are loaded only if you opt in through the consent banner. See the [privacy policy](privacy.html) for details.

## Deploy to Netlify

Connect the repository to Netlify and deploy the project root. No build command is required; [`netlify.toml`](netlify.toml) sets the publish directory to `.`. The [`_headers`](_headers) file supplies the site's response security headers.

## Project layout

- `index.html` and the other root HTML files are the site pages.
- `assets/shared/` contains site-wide styling, shared components, form styles, and privacy-consent behavior.
- `assets/save/`, `assets/char/`, and `assets/config/` contain tool-specific code and styling.

For bugs or suggestions, open an issue in the [GitHub repository](https://github.com/jakoballen/shroudforge).
