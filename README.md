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

Rendering is done by the standalone [concept-mapper](../concept-mapper) library, which also has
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

Blocks tagged `concept-map` work too.

## Settings

- **Theme**: *Obsidian* (default) follows your vault's colours and font, light or dark. Or pick
  one of concept-mapper's themes: default, classic, dark, forest, ocean, sepia, mono.
- **Default direction**: for blocks without a `direction` line.
- **Three-way relations**: a plain forking line, or a small circle at the junction.

Hover over a map for **Copy SVG**. The copy has the theme's colours resolved, so it pastes
cleanly into other apps.

## Build and install

The plugin depends on the library through a sibling checkout (`file:../concept-mapper`), so clone
both side by side:

```sh
cd ../concept-mapper && npm install && npm run build
cd ../obsidian-concept-mapper && npm install && npm run build
npm run deploy     # copies main.js, manifest.json and styles.css into the vault
```

`deploy` writes to `~/Documents/orak_iii/.obsidian/plugins/concept-mapper`. Set
`CONCEPT_MAPPER_PLUGIN_DIR` to target another vault. Then enable **Concept Mapper** under
Settings → Community plugins.

`npm run dev` rebuilds on change. Rebuild the library first if you change it.
