# The old game with the new look

The owner's decision, 2026-12-26: this game (three.js, in the browser) is the game again. The Unity game ("Portage",
`~/Documents/bwca-next`) is where the look, the map size, the lake arrivals and the inventory design come from.

## What stays and what moves

| Stays as it is here | Comes from the Unity game |
|---|---|
| Controls, mechanics, co-op, story, permits, tasks, money, outfitters | Graphics, models, animations, sky, water, forest, shore |
| Which screens there are and what they do | The style of the screens (paper, ink, lettering) |
| The whole BWCA | The smaller world: a third across, heights 0.6, trees, people and canoe at real size |
| | Arriving at a lake: its card (shape, name, size, depth, fish, camps, the odd line) |
| | Inventory: your side of the page, the canoe floor, food, fish, clothes, water, upgrades, less clutter |
| | Loading and unloading for a portage |

Wildlife, hunting and things to do at camp are in [wild-and-camp.md](wild-and-camp.md) (the owner, later the same day).

**No flicker.** The owner on the Unity game: "the biggest thing with the new one is flickering we want to avoid". Every part
of the look that is ported is filmed with the camera still and slowly moving, and compared frame to frame, before it goes in.

## Facts the plan rests on

- **Shrinking alone does not shorten a crossing.** Here the canoe is seen at 12.5 m/s on the full-size map. The Unity
  canoe cruises at 2.8 m/s on the third-size map, the same as 8.4 m/s here. One real kilometre takes 80 s here and about
  119 s there. To make crossings shorter the canoe on the small map must beat 4.2 m/s. Start at 6 m/s: about 56 s, 30 %
  less than now. The owner tunes it by hand (`src/pace.js`).
- **The Unity art is made in code.** No image, model or animation files: about 7,300 lines of shader and the C# that
  builds the meshes and poses. It has to be rewritten in JavaScript and GLSL; nothing can be exported and dropped in.
- **The small map is the same data.** `Tools/export-world.mjs` there makes it from our v9 bake. The Unity export is 2.7 GB
  and is not for the web; we scale our own tiles instead, with the same number of samples, so the download should stay
  about the same.
- **33 source files here use the map's cell size or origin**, so the scale is a change of its own, tested on its own.
- **Old seasons store places in metres.** They will not fit the small map. Default: a new season on the small map; old
  seasons are kept, not deleted.

## Stages, each one playable

1. **Portages and the inventory.** Does not depend on the map or the look, and fixes the biggest complaint.
   - Beside a loaded canoe at a landing, one held key, "Load up for the carry": heaviest pack on the back, next on the
     chest, one thing in the hand, then the canoe up. Let go at any time to stop there. A tap is still one thing.
   - At the far end one held key, "Load the canoe": each thing back to its old place on the floor.
   - What is left behind is named in the prompt before you walk off.
   - Paddles and rods ride tied in the canoe (this replaces the 2026-10-31 rule that only the dilly bobs allow it).
   - The page: body, back and chest open together; the canoe as a 14 x 5 floor; then food, fish, clothes, water,
     upgrades and clutter as in `docs/port/items.md` there. Co-op sharing must work through all of it.
2. **The small map**, whole BWCA, old look, with the faster canoe (agreed 2026-12-26): scale, speeds, clock, portage lengths,
   task distances, story places.
3. **Lake arrivals and more to do.** The card, then the small trails behind campsites and the finds on each lake from
   the Unity game. This answers "nothing to do at camp" without new survival rules.
4. **The look, land and water:** ground, rock, forest, understory, shore, water, sky, light.
5. **The look, people and things:** canoe, paddler, packs, camp, animals, and their animations.
6. **The screens** in the new style.

Each stage: checks in two browsers for co-op, a frame-time comparison with the version before it, then the owner plays it.

## Risk to settle early

The look runs in Unity on a desktop graphics API. Whether a browser can draw it as fast is not known. Before stage 4 is
built out, one shoreline with forest and water is ported and timed against the present look.
