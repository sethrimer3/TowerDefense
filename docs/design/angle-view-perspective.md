# Angle view: perspective rules

Every building drawn for Angle view follows these rules. They are not derived
from the top-down art: each building is modelled as blocks (`angle-blocks.ts`)
and drawn by one renderer, so they all share one camera, one scale and one
light.

## Camera

- The camera looks from due south, down at 45 degrees.
- Oblique projection, in art pixels (8 a cell): screen `x = x`, screen
  `y = y - z`. The ground (`z = 0`) is exactly the top-down board, so lots,
  roads and units keep their places.
- What follows from that, and must stay true:
  - A south-facing wall shows at its full height. A flat top shows at its full
    depth.
  - North, east and west walls are never seen.
  - A roof slope facing north shows foreshortened (at 45 degrees it would be
    edge-on). A south-facing slope shows deeper than its plan.
  - Something tall covers what stands north of it, never south of it.

## Footprint

- A building's base is its lot, one art pixel in on every side (the outline
  is drawn round it). Nothing reaches past the lot to the east, west or south.
- Everything above the ground shows as height, so the sprite rises north of
  the lot by its tallest point's height (its depth), and is drawn lifted by
  that much (`liftOf`).
- A building keeps its gameplay footprint, shape and orientation. Its door
  faces south, toward the viewer.

## Scale

| Part | Height (art px) |
|------|-----------------|
| Storey | 7 |
| Plinth or footing course | 2 |
| House walls | 7 |
| Hall walls | 9 |
| Tower shaft (2 × 2) | 18 |
| Battlement merlons | 2 |
| Keep curtain | 10, great tower 22 |
| City wall (two cells thick) | 8, then a parapet and merlons, 10 in all |
| Stone gate | towers 16, gatehouse 12, each with battlements |
| Bastion (ballista) | 12 to the deck, 14 with battlements |
| Fence rail, post | 4, 6 |
| Yard props | 2 to 5 |

## Roofs

- Hall and house roofs rise one pixel for every two in (about 27 degrees,
  `ROOF_PITCH`). A ridge runs along the footprint's longer side (east–west
  when it is at least as wide as it is deep).
- Tower caps are steeper: hipped caps at 45 degrees, cones and spires two up
  for one in.
- East–west ridge: the south slope shows as one face with tile courses, about
  three quarters of the plan's depth; the north slope shows as a thin dark
  band above the ridge.
- North–south ridge: the south gable end is a wall triangle. The west slope is
  lit, the east slope is in shade, and the ridge line runs up the screen.
- Eaves overhang the walls by one pixel on the south and leave a shadow line
  on the wall below.
- Round towers take cones, square towers take hipped (pyramid) roofs or
  battlements.

## Walls

- The city wall, stone gates and bastions are blocks too (`angle-walls.ts`),
  in the area's own stone. Each wall stone is a cell of a wall two cells
  thick; it gets a parapet and merlons only on a side open to the outside
  (or a breach), none toward the city or where it runs into a gate or
  bastion.
- A wall stone's art is cut from a model of it and its neighbours, keeping
  only the pixels it draws, so stones join with no seams and the nearer
  stones, painted later, cover it. Its outline is drawn inside its
  silhouette, so joined stones meet without one.
- A gate in a wall running east–west shows its passage through an arch in
  its south face; where the outside is south its doors show and swing
  inward. In a wall running north–south the gatehouse roofs the passage.
- Spikes stand on the ground at the wall's foot. Ballistas stand on the
  deck of their bastion or on the gate's towers or gatehouse.

## Light

- Light comes from the upper left (high, from the north-west).
- Every material has a four-tone ramp, dark to light. Faces take:
  - Flat tops and west-facing slopes: tone 3 (lightest).
  - South-facing slopes: tone 2, with course lines in tone 1.
  - South walls: tone 2, with joints in tone 1.
  - East-facing slopes: tone 1.
  - Recesses (doors, windows, under eaves): tone 0 or darker.
- Round surfaces shade by their facing: lit on the left, dark on the right.

## Edges

- The silhouette's outline is not part of the art. The sprite loader draws it
  round the whole building.
- Inside the silhouette, where a nearer part stands in front of a farther one,
  the farther part takes a dark line along the nearer part's edge, as if each
  part had its own outline.

## Detail

- Doors, windows and emblems go on south walls and south gables only.
- Stone walls: courses every 3 rows, blocks staggered. Brick: courses every 2.
  Planks: vertical, seams every 3 columns. Timber framing: dark posts at the
  corners and every 6 columns, plaster between.
- Roofs are laid in pieces, each its own shade: barrel tiles in columns
  (lit crest, shaded trough, rounded lips), staggered slates with scalloped
  ends, staggered wooden shingles weathered unevenly, streaky thatch with a
  ragged layered edge, lead sheets between lit standing seams. A south
  slope shows each course as two rows of faces over a row of butt ends.
- The city wall, gates and bastions are dressed ashlar: staggered blocks
  with a lit chamfer on top and left, a shaded right edge and sunk joints,
  a darker plinth course, a lit coping under the walk, merlons capped in the
  light, and staggered flagstones on top.
- Yards lie on the ground (`z = 0`) inside the lot. Their fences and props are
  blocks like everything else, standing up by the heights above.

## Damage

- Damage only repaints: soot and cracks at stage 1, more cracks and missing
  roof tiles at stage 2, holes and embers after that. The silhouette never
  changes.
