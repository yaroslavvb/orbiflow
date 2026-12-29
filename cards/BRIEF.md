# Brief: the content of the information cards (Fenchel–Nielsen page)

> **Kept as it was used.** This is the brief the eight writers of the cards had on 4 and 5 Dec 2026 (AI agents, one for each file of this folder).
> Its paths are those of the working folder of that night: `content/in/` held the famous list's texts cut by
> group (from `docs/data/famous-orbifolds.json`) and, under `even-more/`, copies of
> `tools/famous-orbifolds-even-more/*.json`; `content/out/` is this folder (`cards/`); `tools/validate.mjs` applied
> the checks that `tools/build-cards.mjs` applies now (`problemsOf`: run `node tools/build-cards.mjs --check`).
> A card that is written or mended later should follow the same rules.

## What this is for

The Fenchel–Nielsen page (https://yaroslavvb.github.io/animated-groups-fable/fenchel-nielsen-cut.html) shows 2D
orbifolds: a pattern's symmetry folded into a small surface, named by a signature such as `237`, `∗532`, `23∞`, `o33`.
Beside the picture is an ⓘ. Pressing it will open a card about the surface on the screen. The owner of the page
(a professional mathematician; his readers include geometers who know these surfaces
at first hand) asked for the card in these words, 4 Dec 2026:

> it should pop up some information explaining why that orbifold is significant ... compelling lay out explaining why
> it's significant, personal connections, maybe connections with other fields ... interactive, so it pops up, and
> then people can click to view more things ... let the person explore a bit more background about this group,
> including the history ... It shouldn't be very heavy on text, but heavy on history, connection, and people.

and earlier that day: "focus more on this human element rather than technical stuff, unless this technical stuff is a
connection, a surprising connection between fields".

So a card is not prose. It is a small set of **tappable items**: a one-line hook, a timeline of dated events with the
people in them, connections to other fields, and relatives among the other surfaces. Each item shows a few words; a
tap opens one or two sentences. You are writing those items for one group of surfaces.

## What you are given

- `content/in/<your group>.json`: for each surface of your group, the owner's research (fields `summary`,
  `realWorld`, `history`, `examples`, `applications`, `personalConnections`, `references`, `related`) and
  `VERIFIED_STORY`: the few sentences the page shows today. **Every fact in a VERIFIED_STORY was checked against a
  source on 4 Dec 2026 and can be used as it stands.**
- `content/in/_ids.json`: the ids and signatures of all 103 surfaces (for `kin`).
- `content/in/_general.json`: checked texts about the kinds of surface, about cutting into pairs of pants, and about
  the word orbifold.
- `content/people-seed.json`: people who already have an id. Use these ids; add new people in your own file.
- `content/exemplars.json`: three finished cards. Match their size, tone and shape.

All paths are under `<working folder>/`.

## The research is a lead, not a source

The research texts were written by another AI agent. They are rich and mostly right, and they also contain things that
cannot be confirmed: invented anecdotes ("Conway loved to compute this on a blackboard"), "reportedly", "famously
declared", quotes with no source, wrong attributions and wrong years. The page already found one such error in it
(it calls `∗3333` the symmetry of Escher's Circle Limit IV; Dunham's 2009 paper, which it cites, says the opposite).
A card under the owner's name will be read by people who knew some of these mathematicians. So:

- **Every person, year, place, number, title and quote you put on a card must be confirmed by a source you opened
  yourself** (WebSearch, then read the page), unless it is in a VERIFIED_STORY or in `_general.json`.
  Good sources: Wikipedia (English, German, French), MacTutor biographies, the original paper or book, a journal's
  page, a museum or institute's page, an obituary, a published interview. A search-result snippet alone is not
  enough for a quote or a year: open the page.
- What you cannot confirm, leave out. Never soften it into "reportedly" or "it is said".
- **Quotes**: only words you have seen verbatim in a reliable source, at most 15 words, with the source in your
  checks file. Translated quotes say so in the checks file.
- **No invented colour**: no feelings, habits or sayings of a person unless a source gives them.
- If the research and a source disagree, the source wins; write the disagreement into your checks file under
  "Research errors" so the owner can correct his list.
- Mathematics you state must be right. If unsure of a statement (an index, a count of symmetries, "the smallest"),
  check it or leave it out.

## An update from the owner (4 Dec 2026, late evening): general information, not the page's cutting

While this work was under way the owner wrote: "current information cards have information based on the earlier
Fenchel-Nielsen about cutting into pairs of pants, but the focus has shifted. The Fenchel-Nielsen functionality is
advanced, so it's hidden away, and instead they should have more generally available information there."

So a card says what a surface is and why it matters **in general**, as an encyclopedia would, not what this page's
cutting tool does with it:

- Do not describe a surface by the page's cutting: no "the test piece of this page", "Twists that show", "two
  points to cut between", "a handle to open", "every cut looks like every other", "its Length and its Twist". Some
  VERIFIED_STORY texts speak so (they were written for the earlier focus): do not carry those sentences over.
- No "this page", "here", "on this page" in a card at all. A card must read the same anywhere.
- Pairs of pants, Fenchel and Nielsen, Lengths and Twists may still be named **where they are the mathematics or the
  history** (the pair of pants `fff` as the building block; Mirzakhani's counts; the Petersen graph of the ways to
  cut `22222`), in a sentence, never as the card's point. "How many numbers its shape takes" is general and fine.
- For a surface with no history of its own, the hook says what it is the simplest or first example of, in general
  terms ("the smallest surface with a handle and two cone points").

## The shape of a card

Write one JSON file, `content/out/<your group>.json`:

```json
{
  "cards": { "<id>": { ...card... }, ... },
  "people": { "<person id>": { "name": "Felix Klein", "born": 1849, "died": 1925, "tag": "geometer, Göttingen" }, ... }
}
```

A card:

```json
{
  "name": "The Hurwitz orbifold",
  "hook": "Nothing hyperbolic without mirrors is smaller, so it sets the limit on how symmetric a surface can be.",
  "family": "kind-triangle",
  "events": [
    { "y": 1878, "who": ["klein"], "head": "Klein finds the first surface at the limit",
      "text": "At 29, studying an equation of the seventh degree, Felix Klein finds a surface with three handles and 168 symmetries. It folds onto this orbifold." }
  ],
  "links": [
    { "field": "art", "y": 1993, "who": ["ferguson"], "head": "Carved in marble",
      "text": "Helaman Ferguson’s The Eightfold Way, at the mathematics institute in Berkeley, is Klein’s surface in Carrara marble." }
  ],
  "kin": [ { "id": "star-237", "why": "the same with mirrors" } ],
  "sources": [ { "t": "Hurwitz’s automorphisms theorem (Wikipedia)", "u": "https://en.wikipedia.org/wiki/Hurwitz%27s_automorphisms_theorem" } ]
}
```

Field by field:

- `name` — what one calls it, at most 30 characters, no signature in it. A proper name where there is one ("The
  modular surface", "Bolza’s surface, folded"), else what it is ("The honeycomb kaleidoscope", "The step"). Sentence
  case. Not the research's catalogue names ("Full Icosahedral Reflection" is not how anyone says it).
- `hook` — one sentence, at most 140 characters: why this one is worth knowing. Concrete, no adjectives of praise.
  Where no one has studied this surface for its own sake, say so plainly and say what it is here for ("No one’s name
  is on it. It is the plainest surface with both a handle and a crown.").
- `family` — the kind whose story stands behind it (the card links to it): one of `kind-sphere`, `kind-frieze`,
  `kind-wallpaper`, `kind-triangle`, `kind-cusp`, `kind-funnel`, `kind-closed`, `kind-cone` (spheres with cone
  points: pillows), `kind-mirror` (kaleidoscopes, crowns, mirrors on a surface), `kind-crosscap`, `kind-bad`.
- `events` — the timeline: 3 to 6 for a surface with a history, 0 to 2 for one without (its `family` carries the
  history then). Sorted by year. Each:
  - `y`: the year, a number (negative for BC). `when` (optional): how to print it when a number will not do
    ("about 300 BC", "1978–80", "1860s").
  - `who`: ids of the people in it (may be empty). An event is something a person did or found, or a thing that
    happened: not a property of the surface.
  - `head`: at most 48 characters, present tense, the actor first: "Hurwitz proves the limit", "Escher gets a
    shock". No full stop.
  - `text`: one or two sentences, at most 240 characters. Who, where, what, and why it mattered or how it came
    about. Prefer the human detail a source gives: an age, a letter, an exile, a rival, a rediscovery, a mistake.
- `links` — connections to **other fields** and to the world outside mathematics: 2 to 4. Each has `field` (one of
  the ids below), `head` (at most 40 characters: the thing itself, "Buckyballs", "Fermat’s Last Theorem"), `text`
  (one or two sentences, at most 240 characters), and optionally `y` and `who`. A link is where a chemist, a
  physicist, a weaver, a number theorist or a child would meet this surface. Do not repeat an event.
- `kin` — 2 to 4 relatives among the 103 (ids from `_ids.json`), each with `why`, at most 36 characters, lower case,
  completing "∗237 is …": "the same with mirrors", "next in the row", "its flat cousin", "Klein’s quartic folds
  onto it". The research's `related` is a starting point; check each relation is true.
- `sources` — 2 to 4 pages a reader could open to read more, the best you used: `t` (title and where, "Klein
  quartic (Wikipedia)") and `u`. Prefer stable pages.

Fields (`field`):
`number` number theory · `algebra` algebra, equations, groups · `analysis` functions and differential equations ·
`topology` knots and other topology · `physics` · `chemistry` · `biology` · `crystals` crystals and minerals ·
`art` · `craft` ornament, textiles, tiling, weaving · `building` architecture and engineering · `games` games and
sport · `computing` computing, codes, cryptography · `music` · `nature` · `everyday` everyday things.

People (`people` in your file): everyone your cards name in `who` and who is not in `people-seed.json`.
`id`: surname in lower-case ASCII, hyphens for spaces (`van-t-hoff`, `goodman-strauss`; add an initial if two share a
surname: `borwein-j`). `name` as usually written. `born`, `died`: years, `null` for a living person or where unknown;
check them. `tag`: at most 40 characters, what they were and where, lower case except names: "geometer, Göttingen",
"sculptor and mathematician", "crystallographer, St Petersburg". If a seed entry is wrong, correct it in your file
under the same id and note it in the checks file.

### The models (since 28 Dec 2026)

His ask that day: "maybe the information card should also include this extra information. I want to find interesting
homeomorphic examples of surfaces which are famous or have literature covering it." Under a surface's own story its card has a
gallery: every other drawing that the Surface has of it (`src/surface-views.js`), each a small picture with its name, and under
a press its story. One story serves every card that the drawing stands on, so it is told of the shape and not of the surface.
They stand in `cards/models-*.json`, by the drawing's id:

```json
{ "models": { "costa": { "y": 1984, "when": "…", "who": ["hoffman", "costa"], "text": "…", "sources": [{ "t": "…", "u": "https://…" }] } }, "people": {} }
```

- `text`: 180 to 320 characters, two to four sentences: who made it, when and why; what one sees in it, or why it is this
  surface at all; the human or surprising detail that a source gives. The year stands before it already, and the name above it.
- `y`: a whole number, or left out where nothing has a year. `when`: only where a number will not do, at most 16 characters.
- `who`: at most four people. `sources`: one to three pages that a reader can open, the best first.
- Where a drawing is a cover, the card says of how many copies of the surface it is made. The story need not.

### The kinds and the two accounts

If your assignment lists `kind-…` cards (or `pants`, `orbifold`), write them in the same shape, with `"family": null`:
the story of the whole kind (who first listed or studied such surfaces, the turning points, where they meet other
fields), 4 to 7 events. They also serve any surface a visitor types that is not on the list, so say nothing in them
that is true of only one surface. `kin` of a kind: 3 to 5 of its best-known members.

## The voice

The page speaks plainly, as in the VERIFIED_STORY texts and the exemplars. Copy that:

- Short declarative sentences. People and years. Ordinary words: "turns" and "mirrors", "a surface with three
  handles", "folds onto", "cone point", "cusp". British spelling (colour, centre, neighbour).
- No formulas, no group names (PSL(2,7), A₅, D₂h), no "χ", no "cost", no crystallographic names (p4g, cmm), no
  Schläfli symbols. Counts of symmetries in words or digits are fine ("168 symmetries"). The few exceptions are
  names that are the story: "the Monster", "Fermat’s Last Theorem".
- **Never mention area. Never mention scissors.** (Two rules of the owner's for these cards.)
- No praise words: famous, famously, remarkable, beautiful, profound, deep, elegant, iconic, legendary, celebrated,
  stunning, crucial, fundamental. Say what happened; the reader will judge.
- No em dashes; use a colon, a semicolon or two sentences. Typographic apostrophes and quotes (’ “ ”). Write ∗ for
  the star in signatures, ∞ for a cusp, × for a crosscap, as the VERIFIED_STORY texts do.
- Do not address the reader ("you"), do not ask questions, do not begin with "Imagine".
- A card must not say the same thing twice. The hook, the events and the links each carry something of their own.
- A surface's signature is not explained on every card (the page does that elsewhere).

## Your checks file

Write `content/out/<your group>.checks.md` as you go (so that the work survives if you are stopped):

```
## <id>
- [ok] Hurwitz proved the bound in 1893, in Zürich — https://en.wikipedia.org/wiki/Hurwitz%27s_automorphisms_theorem ("... 1893 ...")
- [verified-story] Klein found the quartic in 1878, at 29
- [dropped] "Klein considered the paper one of his finest" — no source found
### Research errors
- says ..., but <source> says ...
```

One line per claim you used or dropped. `[verified-story]` for what you took from VERIFIED_STORY without
re-checking. For `[ok]` give the URL you opened and a few words of what it says.

## How to work

1. Read this brief, the exemplars, the seed people, then your input file.
2. Take the surfaces one at a time. Draft the card from VERIFIED_STORY and the research; list the claims that are
   not yet verified; check them (search, open the page, read); cut what fails. Write the card into your output file
   and its checks into the checks file **after each surface**, so the files are always valid and current.
3. When all are done, read the whole output once more for the voice rules and for repetition between cards of your
   group (the same sentence about Conway's footprints must not stand on seven cards: say it once on the kind's card,
   and on each card say what is that card's own).
4. Validate: `node <working folder>/tools/validate.mjs content/out/<your group>.json`
   and mend what it reports.
5. Report back in a few lines: how many cards, how many claims dropped, the research errors you found, anything you
   could not settle.

Use only your own two output files. Do not touch the git repositories. Do not start other agents.
