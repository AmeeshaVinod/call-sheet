# Call sheet

A tiny call sheet for a film shoot day. Plain HTML, CSS and JavaScript, no build step.

- Run: `npx serve` (opening index.html directly won't load the modules)
- Test: `npm test`

## How it works
Your draft is saved in this browser. "Share link" puts a read-only copy of the sheet
inside the URL, so it opens on any phone without a server. Anyone with the link can read
it, and later edits need a new link.

## AI use
Claude generated the first version of the app, tests and this README.
One thing I fixed by hand: TODO

## Cut, and next
Cut: multiple shoot days, editing a row (remove and re-add), a live-updating link,
and an LLM parser (pasting uses fixed rules, one scene per line).
Next: edit in place, then short links backed by a small database.

## Time spent
TODO
