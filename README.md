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

MyAnimeList counts every season, film and special as an anime of its own, and so does the number on the site. They are
in three lists:

- `catalogue/picks.txt`: the shows. One per line: MyAnimeList id, title, genres, moods, intensity, darkness, how
  approachable it is, themes and a short, plain description.
- `catalogue/extras.txt`: later seasons, films and other extras, each with the show it belongs to. They can be searched
  for but are never suggested.
- `catalogue/seasons.txt`: which entries are the seasons of one show. That is where "4 seasons, 89 episodes" comes from.

After changing any of them, run:

```bash
npm run enrich
```

This looks every id up in two public collections. The year, studio, episodes and score are MyAnimeList's own, from a
[daily copy](https://github.com/LeoRigasaki/Anime-dataset) of its numbers; the posters and other titles come from the
[anime-offline-database](https://github.com/manami-project/anime-offline-database), which also fills in the few anime
missing from the first. What both get wrong or leave out is put right in `catalogue/corrections.json`. If an id belongs
to a different title, the script says which one and writes nothing.

It writes `src/data/catalogue.json` with the shows, which the page needs to begin, `src/data/extras.json`, which follows
right after it, and the descriptions, spread over 64 small files in `src/data/pitches`. One of those is fetched whenever
somebody opens an anime.

The season list is fetched live from [AniList](https://docs.anilist.co) when a visitor gets near it, and falls back to
recent shows from the catalogue. AniList's API is free for sites that don't make money, see its
[terms](https://docs.anilist.co/guide/terms-of-use).

## The artwork

The landscape and the sea were rendered offline and are shipped as finished pictures in `src/assets/scene`, the
landscape three times: for phones, for most other screens, and in 4K for large ones.
The browser only layers them, fades between times of day, and adds wind, drifting clouds and petals. Further down the
page, `src/scene/Glass.ts` bends that landscape through every element with the class `glass`, the way a lens would.
The scripts that made them are in `art`, with instructions at the top of each file. The site doesn't need them.

The loading screen in `src/opening` is drawn by the browser alone. The build puts it into `index.html` itself, so it is
there before anything else has loaded, and it opens once the first view is complete.

## Credits

- Posters, years, studios, episode counts and scores: [MyAnimeList](https://myanimelist.net), in part through the
  anime-offline-database, which is under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  `src/data/catalogue.json` and `src/data/extras.json` stay under the same licence.
- Which entries are the seasons of one show was worked out with the help of
  [anime-lists](https://github.com/Fribb/anime-lists) and [Anime-Lists](https://github.com/Anime-Lists/anime-lists).
- The season list, with its covers and synopses: [AniList](https://anilist.co).
- Fonts: Instrument Serif, Zen Kaku Gothic New and Shippori Mincho B1, all under the SIL Open Font License.

AnimeRadar is a fan project and isn't affiliated with any of these.
