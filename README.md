# Lucky Pony 3D

A free 3D horse-racing lucky draw for parties, team events and giveaways. Add
your guests, draw the riders, and let the race pick the winners on the big
screen.

**Play it:** https://seowjinsheng-code.github.io/lucky-pony-3d/

Everything runs in the browser. There is no server and no account: names,
photos and results stay on the device that runs the game.

## What it does

- **Lucky draw as a race.** Pick how many riders run and how many of them win.
- **Real faces.** Upload a photo for each rider; it is fitted to the jockey's
  head and the skin tone is matched automatically.
- **Rounds.** Past winners are skipped in later rounds. Every round is kept in
  the race history and can be deleted to put its winners back in the draw.
- **Your event's branding.** Set the event name, logo and accent colour in
  Settings. They appear on the title, the trackside boards and the infield
  monument.
- **Built for a projector.** Fullscreen mode, three cameras (broadcast, follow,
  aerial), live standings, music and crowd sound.
- **Up to 28 horses at once** on an ordinary laptop.

## Use it

1. Open the game and press the gear to open **Settings**.
2. Under **Riders & photos**, import your list of names (one per line) and add
   photos if you like.
3. Under **Race**, choose the number of riders, the number of winners and the
   track distance.
4. Under **Event branding**, set the event name and upload your logo.
5. Close Settings and press **Draw & race!**

Use **Export backup** to save the whole setup (branding, riders and photos) to
a file, and **Restore backup** to load it on another computer.

## Privacy

Rosters, photos, branding and race history are stored only in your browser
(IndexedDB). Nothing is uploaded. Clearing the browser's site data removes
them, so export a backup before an event.

## Run it locally

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev      # development server
npm run build    # static site in dist/client
npm test         # run after a build
```

`dist/client` is a plain static site. Host it on any static host. It is built
for the root of a domain; to serve it from a sub-folder (as GitHub Pages
project sites do), run `node scripts/rebase.mjs /your-folder` after the build.
The included workflow does this and deploys to GitHub Pages on every push to
`main`.

Add `?perf` to the address to show a frame-time recorder during a race, which
helps when a machine struggles.

## Licence

Code: MIT, see [`LICENSE`](LICENSE). Music, sounds and fonts keep their own
licences, listed in [`NOTICE.md`](NOTICE.md).
