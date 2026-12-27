# AnimeRadar

Say what you're in the mood for and how much time you have, and AnimeRadar suggests anime that fits.
It is a static React and TypeScript site: no server, no accounts. Lists stay in the visitor's browser.

## Run it

```bash
npm install
npm run dev
```

`npm run build` writes the finished site to `dist`, and `npm run lint` checks the code.

## Put it on Netlify

Connect the repository. `netlify.toml` already holds the build command, the publish folder and the Node version.

## The catalogue

`catalogue/picks.txt` is the hand-written part, one show per line: MyAnimeList id, title, genres, moods,
intensity, darkness, how approachable it is, themes and a short, plain description. After changing it, run:

```bash
npm run enrich
```

This looks every id up on MyAnimeList through the [Jikan API](https://jikan.moe) (about four minutes, because of its
rate limit), adds the poster, year, studio, episodes and score, and writes `src/data/catalogue.json`. If an id
belongs to a different title, the script says which one and writes nothing.

`npm run enrich -- --offline` takes the same facts from the
[anime-offline-database](https://github.com/manami-project/anime-offline-database) instead. The file in the repository
was made this way, so its scores are averages across several anime sites rather than MyAnimeList's own.

The season list is fetched live from Jikan when a visitor gets near it, and falls back to recent shows from the catalogue.

## The artwork

The landscape and the sea were rendered offline and are shipped as finished pictures in `src/assets/scene`, the
landscape three times: for phones, for most other screens, and in 4K for large ones.
The browser only layers them, fades between times of day, and adds wind, drifting clouds and petals. Further down the
page, `src/scene/Glass.ts` bends that landscape through every element with the class `glass`, the way a lens would.
The scripts that made them are in `art`, with instructions at the top of each file. The site doesn't need them.

## Credits

- Posters and the season list: [MyAnimeList](https://myanimelist.net), through Jikan.
- Years, studios, episode counts and scores in `src/data/catalogue.json`: anime-offline-database, under the
  [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). That file stays under the same licence.
- Fonts: Instrument Serif, Zen Kaku Gothic New and Shippori Mincho B1, all under the SIL Open Font License.

AnimeRadar is a fan project and isn't affiliated with any of these.
