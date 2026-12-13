# Concept Mapper for Obsidian

Draw concept maps in your notes from plain sentences. A concept map follows one rule: **the
node–edge–node sequence of labels reads as a sentence in the direction of the arrow**
([Glasseye, Semi-supervised](https://www.glasseye.ink/i/156295648/semi-supervised)). So you
write the sentences, with each relation wrapped in `=…=`:

````markdown
```conceptmap
Tensorflow =implements= deep neural nets
Tensorflow =was developed by= Google
```
````

Rendering is done by the standalone [concept-mapper](https://github.com/coppeliaMLA/concept-mapper) library, which also has
a CLI and a browser bundle, so the same maps work outside Obsidian.

## Syntax

````markdown
```conceptmap
direction TD                         %% optional: TD (top down) or LR (left to right)
Keras 3 =is a high level API for= Tensorflow
Tensorflow =was developed by= Google
X =processes= Y =for= Z              %% three-way relation: X forks to Y and Z
```
````

- `A =rel= B`: an arrow from A to B labelled "rel".
- `X =processes= Y =for= Z` (or `X =for= Z =processes= Y`): a three-way relation. A line from X
  forks into a "processes" branch to Y and a "for" branch to Z.
- `A == B`: an unlabelled arrow. `A` alone: a concept on its own. `%%`: a comment.
- The same text names the same concept everywhere in the block.
- A leading article is dropped (`a sample space`, `the sample space` and `sample space` are one
  concept), and a name used both singular and plural is one concept, labelled "container(s)".
- Classes (sets of things: `a dog`, `containers`) are drawn with rounded corners, objects (single
  things: `Google`, `the host`) with sharp ones.

The full syntax is in the [concept-mapper README](https://github.com/coppeliaMLA/concept-mapper#syntax).

Blocks tagged `concept-map` work too.

## Settings

- **Theme**: *Obsidian* (default) follows your vault's colours and font, light or dark. Or pick
  one of concept-mapper's themes: default, classic, dark, forest, ocean, sepia, mono.
- **Default direction**: for blocks without a `direction` line.
- **Three-way relations**: a plain forking line, or a small circle at the junction.

- **Link to notes**: on by default (see below).

## Zoom and pan

Hold Cmd/Ctrl and scroll (or pinch on a trackpad) to zoom around the pointer, and drag to pan.
Double-click resets. Hover over a map for the toolbar: zoom in, zoom out, reset, and **Copy as
SVG**. The copy has the theme's colours resolved, so it pastes cleanly into other apps.

## Links to notes

A concept or relation that has a note of the same name is drawn in the link colour. Click it to
open the note (Cmd/Ctrl-click opens a new tab); hover with Cmd/Ctrl held to preview it.

- A concept's note is its name without the article: `A file =is a= abstract object` links "file"
  to `File.md` and "abstract object" to `Abstract object.md`. A concept merged from singular and
  plural ("container(s)") links to `Container.md` or `Containers.md`.
- A relation's note is the whole sentence with the `=` signs removed: the line above links its
  relation to `A file is a abstract object.md`. For a three-way relation every branch links to the
  one sentence's note.
- Matching ignores case, treats "an" as "a" (so `A file is an abstract object.md` matches too), and
  ignores characters that can't appear in file names (`: / \ ? # ^ [ ] | * " < >`).
- Notes are looked up when the map is drawn. After creating a note, re-open the note holding the map
  to pick it up.

## Install

The plugin isn't in Obsidian's community plugin list yet, so build it from source. You need Node
18 or later and git:

```sh
git clone https://github.com/coppeliaMLA/obsidian-concept-mapper.git
cd obsidian-concept-mapper
npm install          # fetches the concept-mapper library from npm
npm run build
```

Then copy `main.js`, `manifest.json` and `styles.css` into your vault's
`.obsidian/plugins/concept-mapper/` folder, or let `deploy` do it:

```sh
CONCEPT_MAPPER_PLUGIN_DIR="/path/to/your/vault/.obsidian/plugins/concept-mapper" npm run deploy
```

In Obsidian, open Settings → Community plugins, turn off Restricted mode if it is on, reload the
plugin list, and enable **Concept Mapper**.

## Development

`npm run dev` rebuilds on change. Without `CONCEPT_MAPPER_PLUGIN_DIR`, `deploy` writes to
`~/Documents/orak_iii/.obsidian/plugins/concept-mapper`.

The plugin uses the [concept-mapper](https://www.npmjs.com/package/concept-mapper) release from
npm. To build against a local checkout of the library instead, clone it beside this repo and link
it:

```sh
npm install --no-save ../concept-mapper    # uses your checkout; rebuild it after changes
npm install                                # back to the npm release
```
