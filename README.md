# Call sheet

A tiny call sheet app: enter one shoot day, and get a clean sheet anyone can open on their phone, in time order.

- **Shoot day:** date, location, general call time
- **Scenes:** number, short description, time
- **Cast:** name, character, call time
- **Extras:** share link, print layout, paste-a-list helper (AI with a built-in fallback), automated tests

No sign-in and no database. The sheet you are editing is saved in your browser.

## Run it

Needs Node 22.9 or newer.

```
npm install
npm run dev     # http://localhost:5178
npm test
```

## Put it online

**Live:** https://ameeshavinod.github.io/call-sheet/

GitHub Pages serves this repository's `main` branch, so a push updates the site. Pages cannot run server code, so there the paste helper uses the built-in reader.

To use the AI helper, import the repository in Vercel instead. There are no build settings to change, and Vercel also runs `api/parse.js`.

### Turn on the AI helper (optional)

Set `ANTHROPIC_API_KEY` in the Vercel project's environment variables and redeploy. Locally, copy `.env.example` to `.env` and put the key there. The key stays on the server.

The endpoint has no sign-in and no rate limit, so anyone who finds a public copy of the app can spend your credit. Set a monthly spend limit on the key before you put it online.

## How it works

| File | What it does |
|---|---|
| `core.js` | Data rules: cleaning, time order, merging, share links |
| `text-reader.js` | Built-in reader for pasted lists |
| `app.js` | The screens |
| `api/parse.js` | AI helper, using Claude |
| `dev-server.js` | Local stand-in for Vercel |
| `styles.css` | The look, following the house design system |
| `tests/` | Tests for everything above except the screens |

### Decisions worth knowing

- **Sharing without a database.** The whole sheet is packed into the link after the `#`, a part browsers do not send to the server. The cost is that a link is a snapshot: after a change, send a new one. The shared sheet shows when its link was made so people can spot an old one.
- **Time order means shoot order.** On a night shoot with an 18:00 call, 01:30 comes after 23:00 and is marked "Next day". Times up to six hours before the general call count as early calls, such as make-up.
- **Missing times say "Time TBC"** and go last. Nothing is guessed, by the app or by the AI, because a wrong time is worse than a missing one.
- **Pasting never overwrites.** New rows are added, details already filled in are kept, lines that could not be read stay in the box, and the whole paste can be undone.
- **Made for people in a hurry.** A shared sheet opens on the call time and location, then the schedule, with nothing to sign in to. On a phone, Share goes straight to the apps people already use.
- **House style.** Grey page, white cards, one blue accent, one black main button per screen, and Light, Dark and System themes. It uses each device's own font, so there is nothing to download and Indian scripts display properly.
- **No framework.** It is two lists and a form, so plain HTML, CSS and JavaScript keep it small and quick to open on a phone.

### Left out on purpose

Several shoot days, crew lists, live updates to shared sheets, and accounts.

## How AI tools were used

**Building it.** I used Claude Code (Claude Opus 5.6). I gave it the brief, and it wrote the code, the tests and most of this README. I then asked it what still needed improving, and had it replace my earlier, simpler version of the app.

**What checking turned up.** The first version passed all its tests, but trying messier, more realistic scene lists showed a serious mistake: "9am-11am" was read as an 11:00 call instead of 9:00. That was fixed and tests were added for it. Claude Code ran the automated tests and checked the app in a desktop browser at phone size.

**Inside the app.** The paste helper can send a pasted list to Claude, which sorts it into scenes and cast. It is built but not switched on in the live version: it needs a paid API key and a server, and GitHub Pages only serves files. It has been tested with stand-in replies, not with the real AI. The live version uses a simple built-in reader instead, which works best with one scene or person per line.
