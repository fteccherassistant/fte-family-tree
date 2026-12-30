# Eccher Family Tree

Franklin Eccher's family tree: 216 people across ten generations, back to Thomas Allred (7th great-grandfather). Built from Franklin's 23andMe family tree, with sourced McNeal and Parrish ancestors added above Pauline McNeal, and sourced Eccher, Battisti, and Benedetti ancestors added above William Eccher.

The site code is adapted, with permission, from Max Greenwald's [greenwald-family-tree](https://github.com/MaxGreenwald/greenwald-family-tree).

A static site, no build step. Open `index.html` in a browser.

- `data.js`: the family (people and who is whose parent/partner). This is the only file to edit when adding family.
- `family.js`: layout and relationship logic (no browser code, tested in Node).
- `app.js`, `styles.css`: the interface.
- `npm test`: checks the data is intact and the layout has no overlaps. After you edit `data.js` on purpose, update the snapshot with
  `node -e "const d=require('./data.js');require('fs').writeFileSync('tests/data-snapshot.json',JSON.stringify({PEOPLE:d.PEOPLE,COUPLES:d.COUPLES},null,1))"`

Relationship labels are calculated from whoever is in focus. The home page starts at Franklin. `?root=` followed by a person id focuses someone else (for example `?root=lori_tucker`).

## Branches

Colors follow the grandparent lines: Eccher, McNeal, Tucker, Osborne, Allred, Sunter, and Sterlaker.

## Adding to a person

Optional fields on any person in `data.js`, shown on their card: `born`, `died`, `notes`, `photo` (an image URL or a path like `photos/name.jpg`, with `photoSource`), `sources` (a list of source names), and `links` (`[{ label, url }]`). A person whose place in the tree is not confirmed can set `probable: true` and `doubts` (the evidence, the gaps, and what would settle the link). The tree card then shows PROBABLE.

## Privacy

Birth dates and places are included only for people who have died. People named "Unknown" are unnamed 23andMe placeholders kept because they connect named relatives (mostly DNA-match cousins).
