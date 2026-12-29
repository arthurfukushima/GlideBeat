# Making clothes and hairstyles for the dancer

Everything learned while building the dancer, her clothes and five hairstyles, so the next ones go faster. Start with the recipe for what you want to add, then read the background it points to.

| I want to add | Go to | Needs Blender |
|---|---|---|
| A colour for clothes or hair | [New colour](#new-colour) | No |
| A piece of clothing | [New piece of clothing](#new-piece-of-clothing) | Yes |
| A dress or a skirt | [New dress or skirt](#new-dress-or-skirt) | Yes |
| Clothes that change what another piece shows, or lie on top of it | [Clothes that affect each other](#clothes-that-affect-each-other) | Yes |
| Shoes or gloves | [Shoes and gloves](#shoes-and-gloves) | Yes |
| A hairstyle | [New hairstyle](#new-hairstyle) | Yes |
| Something from a new drawing | [New model sheet](#new-model-sheet) first | Yes |
| Different hair movement | [Physics](#physics) | No |
| Different movement of a skirt | [How a skirt moves](#how-a-skirt-moves) | No |
| Another way to do a pose in a skirt | [Poses in a skirt](#poses-in-a-skirt) | No |

## How it fits together

```
art/dancer/sheet*.jpg     the drawings
        │ measured by hand, in the sheet's own pixels
art/dancer/*.py           shapes, drawn lines, bones          (Python, runs inside Blender)
        │ build.py
src/dancer/dancer.glb     body, face, fringe, the clothes everyone starts with
src/dancer/clothes/*.glb  one file for each other piece of clothing
src/dancer/hair/*.glb     one file for each hairstyle, with its own bones
        │ model.ts loads and swaps them
src/dancer/wardrobe.ts    which pieces, hairstyles and colours exist, and what goes with what
src/meta/shop.ts          what of it players have to buy, from which level, for how much gold
src/dancer/hair.ts        how each hairstyle moves
src/dancer/skirt.ts       how each skirt moves
```

| File | Contents |
|---|---|
| `art/dancer/body.py`, `head.py` | Her body, camisole, shorts, head |
| `art/dancer/hair.py` | Long hair, fringe, stray lock, and the helpers other hairstyles use |
| `art/dancer/hairstyles.py` | The other hairstyles |
| `art/dancer/clothes.py` | T-shirt, pants, sneakers |
| `art/dancer/dress.py`, `flowers.json` | Sundress, and the flowers printed on it |
| `art/dancer/sandals.py` | Sandals and the foot in them |
| `art/dancer/sports.py` | Sports top, the skin of her waist, and the upper edge of what she wears below a short top |
| `art/dancer/shorts.py` | Shorts with belt, pouches and suspenders, and the end of the T-shirt when it is tucked in |
| `art/dancer/boots.py` | Boots with laces and soles, their slimmer shaft for long pants, and the socks |
| `art/dancer/gloves.py` | Fingerless gloves with plate, studs, cuff and bands, and which skin they hide |
| `art/dancer/ink.py` | Lines, folds and shadows drawn on the surface |
| `art/dancer/rig.py` | Bones, and which bone moves which point |
| `art/dancer/shapes.py` | Geometry helpers |
| `art/dancer/build.py`, `pack.py` | Puts it all together and writes the files |
| `art/dancer/sheets.json` | Where each drawing is on its sheet, for the checking tools |
| `src/dancer/poses.ts` | All poses, and what is different about them in a skirt |
| `src/dancer/model.ts`, `joined.ts` | Loads her files, shows what she wears, and draws many meshes as a few |
| `src/dancer/materials.ts` | Turns stored tones into colours; shading, outline, stage light |
| `src/dancer/strand.ts`, `dancer.ts` | Hair simulation, and what hair bumps into |
| `src/dancer/cloth.ts` | Skirt simulation: a closed ring of the same strands, and what it bumps into |
| `src/dancer/print.ts` | Paints flowers, folds and lines of a printed piece into one picture |
| `src/dancer/pouches.ts` | Tilts the pouches away from a raised thigh, and keeps hands off them |
| `src/app.ts` | Style screen: downloads pieces and puts them on |
| `scripts/dancer/` | Tools to measure and check, see [Checking](#checking) |

Build, from the repo folder:

```
blender -b --factory-startup -P art/dancer/build.py                         # everything, under a minute
blender -b --factory-startup -P art/dancer/build.py -- --only bob,sundress  # only these hairstyles and clothes, seconds
```

- On Windows, Blender is usually `"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"`.
- Add `--save` after `--` to keep `.blend` files to look at.
- Blended surfaces are cached in `art/dancer/__pycache__`, each until its own shape changes. A changed body or head takes longer.
- **Read the log.** It lists triangles for each mesh, every drawn line that found no surface (`left out`), and places where skin comes through clothes.

## Units

One unit is one pixel of `sheet.jpg`, read at a width of 2576 pixels. All tables use sheet positions, so you can check every number against the drawing.

| | Formula |
|---|---|
| Sideways | `x = front column − 350`, or `1731 − back column` |
| Up | `y = 1338 − row` (row 1338 is the floor) |
| Forward | `z = 1290 − side column` |
| Metres | units × 1.6 / 1112 (she is 1.6 m tall) |

- Useful rows: top of the hair 226, chin 439, waist about 700, floor 1338.
- `pt(front column, row, side column)` in `shapes.py` makes a point. In `hairstyles.py` points are `(x, row, side column)`.
- Positive x is **her left**, on the right in the front view. The side drawing shows her left side.
- **Bone names are the other way round:** `L` means the left of the front view, so x is negative.
- Angles on the head: 0° is the front, 180° the back. Positive angles are on the positive x side.
- `INK = 1.25`: shapes end at the inner edge of the drawn lines, because the game adds the outline outside.

## New model sheet

The more a new sheet looks like `sheet-hair.jpg` or `sheet-clothes.jpg`, the less work it is. Ask for front, side and back, the same pose, the same line thickness, and no other clothes over the part to be modelled.

1. Save it as `art/dancer/sheet-<name>.jpg`.
2. **Find its scale.** Drawings on a new sheet are rarely the same size (the heads on the hair sheet are 1.103 times as large). Her face doesn't change, so it can be used for matching:

   ```
   node scripts/dancer/fit.ts art/dancer/sheet-hair.jpg 1728 front 1.1,503,535
   ```

   The numbers are the width to read the sheet at, the view, and a first guess for scale, middle column and chin row. The guess has to be within about 16 pixels. Do the front first, then side and back with `--keep`, which holds the scale. Each drawing gets its own offsets: rows on one sheet differ by several pixels. A front view reaches about 0.88 (1 is identical). Side and back only reach about 0.5, so check those with the next step.
3. Add it to `art/dancer/sheets.json`. A sheet with the clothes sheet's layout and size needs scale 1 and the same offsets. When its pale guide lines are thicker than 4 pixels, `compare.ts` takes them for parts of her; `guides` says how thick they are.
4. **Measure with the grid.** It is labelled in units, so numbers can go straight into the tables:

   ```
   node scripts/dancer/grid.ts out.png hair bob side 1200,300,1420,480 --zoom 5
   ```

   `--model` lays the model over the sheet, which is the quickest way to see where a shape is off.

**Drawings contradict themselves.** An image generator draws each view separately. Follow the two views that agree and write down which one you ignored. So far:
- Ponytail: the front view shows it blown to one side. It is modelled in the middle.
- Half-up: the front view shows a bun on top. It is modelled as the small tail of the side and back view.
- The 3/4 view of the first two sheets has her legs further apart than the front view.
- Sundress, back bow: the back view draws a second bow at the waist. She only has the one in front; the band simply goes round.
- Sundress, waist bow: the side view turns it towards us and lets it stand out. It is modelled after the front view, so from the side it is narrower.
- Sundress, hem and seam: every view draws them hanging lower in the middle, as if seen from above. They are modelled level, between the drawn middle and the drawn corners. While she dances the camera looks down at her, and they curve as on the sheet.
- Sandals: the front view also looks down at them, so the ankle strap and the crossing sit about 10 units higher in it than in the side view. They are modelled after the side view. `?turnaround&at=0,0,1290,8&up=12.5` shows them as the front view does.
- Sundress, folds: side and back view disagree about which side of the fold behind her arm is dark. No drawing shows her right side; the fold there (-86° in `dress.py`) is a guess.
- Athletic, suspenders: from the front they are drawn at their full width, and from the side too, which no flat strap can do. Their width also changes from view to view (13 to 17). They follow the side and the 3/4 view, moved a little inwards, so from the front they look narrower than drawn.
- Athletic, front clips: the side view has them 15 units further back than the front view allows on her body. They follow the front view.
- Athletic, neckline: the side view shows some of the black layer in front. By the front view it lies behind the white cloth there, and it is modelled that way.
- Athletic, upper edge of the shorts: row 727 in front, about 713 at the sides, 702 behind. That is one slanted line, and it is modelled so. The turned-up legs, though, are curved in the front and back view and level in the side view. They are modelled nearly level.
- Athletic, side view: her far leg is further forward than she stands. The near one was followed.
- Athletic, her body: the waist is drawn narrower and the knees lower than hers. She was left as she is, and the clothes follow her.
- Athletic, shadow under the bust: at the sides it is higher in the front view than in the side view. It follows the side view.
- Athletic, back: long hair hides the top's back and where the suspenders cross. Both were invented: a plain tank-top back, and a crossing between the shoulder blades. Flap and stud of the pouches are only in the 3/4 view.
- Athletic, boots: every view looks down at them, so each shows what is nearer to it lower. They are modelled between the views, and level. From the front the toe cap is 4–5 units narrower than drawn between rows 1294 and 1318.
- Athletic, hand: the side view has it about 30 rows lower than the front view, and turned further. It follows the front view, because her arm does.
- Athletic, metal plate: the front and the back view both show it, which a plate on the back of one hand can't do at the drawn size. It is a little smaller (31.6 × 20.8 instead of about 35 × 21) and, like the stud on the index finger, turned a little to the front.

## New colour

Only `src/dancer/wardrobe.ts` changes. The colour appears in the style screen by itself, for sale. Add it at the end of the list: colours open three at a time in that order, and the first one comes with the piece.

- **Clothes:** add a `colour('id', 'Name', '#hex')` to the piece. The shadow and line tones are worked out from it. Give them yourself only if they look wrong.
- **Hair:** add an entry to `HAIR_COLOURS`. It has nine tones and three for the eyebrows, because hair on the sheet is not three flat tones. Copy the colour nearest in brightness and shift it; keep the steps between the tones.

| Hair tone | Where |
|---|---|
| `main`, `end` | The hair, and where it gets darker towards its ends |
| `low` | Valleys of the waves (long hair only) |
| `dark` | Shadows with a crisp edge (all other hairstyles) |
| `under` | Inner side |
| `line`, `faint` | Drawn strands, strong and weak |
| `shine`, `ink` | Band of light, outline |
| `brow` | Eyebrow hairs, the line below, the line on top |

Rules:
- Ids are stored in saved games. Never rename or reuse one.
- Very dark colours need a lighter shadow step than you would expect, or the folds disappear.
- Look at it: `/dev-poses.html?colours` for hair, `?colours=tee` for a piece, both also with `&fever`.
- Hair ties stay brown on purpose, in every colour.

## New piece of clothing

A piece is a **closed solid** that is cut open. That keeps it smooth and lets openings have a real inner side.

A variation of a piece can reuse its shape with another cut. Knee-length pants, tried as a test, were the shape of the pants with the cut at row 1085.

### 1. Shape (`clothes.py`)

- Measure half widths in the front view and front and back columns in the side view, row by row, into a table. `slices` turns the table into a shape whose outline in both views is exactly the table's.
- Sleeves and straps are a `tube` along a line. `join(a, b, k)` melts two shapes together with a seam about `k` wide.
- The shape returns a distance: negative inside. End with `+ INK`.
- For each opening write a **cut**: a function that is negative where the cloth stays, such as `neckline`, `tee_hem`, `sleeve_hem`, `cuff`.
- Things that touch in the drawing, such as sleeve and body below the armpit, need a thin slit, or they melt together. Limit it to the rows where they touch.

### 2. Build (`build.py`)

1. Add the shape to `PARTS`: shape, box around it, whether it is mirrored, triangles, fineness. Mirrored parts only have to be right for x ≤ 0.
2. Add its mesh and its `_lines` mesh to `NAMES`.
3. Copy the T-shirt's block in the clothes section:
   - `opened(...)` makes the cuts, the edge lines and the inner side;
   - `L[name].add(v, f, PLAIN, weights(v), slope(field, v))` stores it;
   - `follow(v, f, cut + distance)` with `seam` sews lines along an opening;
   - `drawn(name, (name,))` adds the folds from `ink.py`.
4. The order matters: `harden('<piece>')` makes a surface available for lines, so call it before drawing on it.
5. Add its shape and cut to the check at the end of the file, the one that logs `skin comes through the …`.

### 3. Folds (`ink.py`)

Add the piece's name to `CLOTHES`, then `mark(piece, 'lines', view, points, width)` and `mark(piece, 'shades', view, runs)`. Each run of a shade is a smooth curve, and runs meet in corners. Front and back marks are mirrored unless you pass `both=False`. Use few: folds that are fine on paper look messy on a moving body.

### 4. How it moves (`rig.py`)

- Weights are worked out from positions, so cloth and the skin under it move together. Use `upper` for tops, `lower` for legs, `shoe` for shoes, `rigid` for anything stiff.
- Where one piece hangs over another, it must move like the one below: `like(v, weights)` copies the weights of the nearest points. The shirt's hem does this with the pants.
- `soften` evens out weights where the body bends sharply, such as the seat in a squat.

### 5. What it hides

Skin under clothes is a mesh of its own (`skin_arms`, `skin_bottom`, `skin_shoes`, `skin_hands`) that is switched off with the piece, so it can't poke through.

Her shoulders and upper arms exist twice. `skin_bare` is for every top that shows her armpits: its weights change slowly along the skin (`webbed` in `rig.py`), so a raised arm stretches it evenly. The part of it under a sports top is `skin_bare_vest`. `skin_arms` is the end of her arm below a sleeve, with weights by position alone, like the sleeve: the other ones would pull it out of there.
- These are cut to fit the first clothes: T-shirt, long pants, sneakers.
- A piece that **covers at least as much** can use them as they are.
- A piece that **shows more skin** (camisole, shorts, sandals) needs a further cut: split the mesh in `split(...)` and list the part that stays visible in the `meshes` of that piece and of `none`. In `split`, each triangle goes to the first part whose test it passes, so list the smaller part first. The new mesh also goes into `NAMES`, `BARE` and `MARKS` in `build.py`, and into `LOOKS` in `model.ts`.
- Skin that only one piece shows belongs in the file of that piece, such as her waist under the sports top (`waist_skin`) or her thighs in the shorts. Let it reach under the cloth and under the skin she already has, give it the same normals and weights there, and nobody sees where one ends.
- What a piece shows can depend on the others she wears: see [Clothes that affect each other](#clothes-that-affect-each-other).

### 6. Add it to the game

1. `src/dancer/wardrobe.ts`: a piece with `id`, `name`, `meshes`, `colours`, and `thick`, how far it stands off her back in metres. Her hair rests on it, and what several pieces have adds up. `front` is how much further than the T-shirt it stands off her chest, for a braid that lies there.
2. `src/dancer/model.ts`: its meshes in `DYED`. `edge` decides how much of it lies in shadow: 0.54 for the light shirt, 0.46 for the pants, 0.4 for the sneakers. A mesh in the piece's second tone (`accent` in its colours) says `accent: 'own'`. Fixed colours, such as soles and metal, go in `LOOKS`. Either way it is drawn together with the others, see [How she is drawn](#how-she-is-drawn).
3. `src/meta/shop.ts`: its level and price in `PIECES`. Without them it costs 500 gold from level 1.
4. `npm test` checks that every mesh exists and that she stays small enough. `tests/progress.test.ts` counts what is for sale.

The style screen, saved games, dev pages and tests pick it up from there. A new slot needs a list in `WARDROBE`, an entry in `STYLE_TABS` in `src/ui/screens.ts` and a value in `defaultOutfit`. If the camera should come closer in its tab, add a frame to `FRAMES` in `src/stage/stage.ts` and name it in `showStyleTab` in `app.ts`. She grooves on the style screen, so leave room for that: her hands reach 35 cm to each side. The six tabs of today fit a phone 320 pixels wide; a seventh would not.

### 7. A file of its own

New pieces don't go into `dancer.glb`, which everyone downloads at the start. They get a file that is only loaded when she puts them on:

1. In `build.py`, write a function that fills layers of its own and returns them, like `make_sandals`. Add it to `OWN_FILES`. `harden` and `cord` take `layers=` and `layer=` for that.
2. In `wardrobe.ts`, add `file: true`. The file has the name of the piece's id.
3. Bones that only this piece has go into `OWN` in `rig.py`.

The game does the rest (`pickClothes` in `app.ts`):
- She keeps what she has on until the file has arrived, and the button blinks. If it doesn't arrive, a message appears and nothing changes.
- Each tab waits for its own piece. Of a dress and a top, the last one chosen counts.
- Before she puts it on, `take` in `stage.ts` hands its shapes to the graphics card and compiles its shaders, beside the pictures that are drawn meanwhile. Without that, the first picture in the shorts came 0.4 s late and in the dress 0.6 s.
- A piece that arrives during a song waits for its end. Even with that preparation, the shorts and the dress still cost about a tenth of a second once, because their suspenders and flowers have shaders of their own.
- If a saved piece can't be loaded when the game starts, she wears what she would have on without it (`without` in `wardrobe.ts`). It stays saved, and opening the style screen tries again.

### Not tried yet

- **Wide or loose clothes** other than a skirt, such as wide sleeves.
- **A skirt without a dress.** The rules for it exist and are tested: two pieces with `skirt: true` never go together. It needs its chains in `rig.py` and an entry in `skirt.ts`.
- **Hats and hair clips.** They would need a new slot, and a place on each hairstyle.

## Clothes that affect each other

The sports top and the shorts are the examples. Read [New piece of clothing](#new-piece-of-clothing) first.

### 1. The rules (`wardrobe.ts`)

They are data, not code. A piece says what it is (`is`), and every piece says what changes about it next to such a one (`next`): which of its meshes go (`hide`) and which come instead (`show`).

| `is` | Means | Pieces that react to it |
|---|---|---|
| `short` | Leaves her waist bare | Pants and her cream shorts show a proper upper edge instead of one that hides inside a top |
| `tucks` | Takes the end of a top in | The T-shirt swaps its lower part, the camisole leaves it out |
| `loose` | A wide top | The suspenders lie on it in another shape |
| `long` | Hangs over her shoes | The boots swap their shaft and socks for a slimmer, shorter shaft |

- `visible(outfit)` works out the meshes from this. The game, the dev pages, the tests and the measuring tools all use it. Never decide anywhere else what shows.
- A mesh in `show` may be in the other piece's file, because it is only needed with that one: the tucked end of the T-shirt is in `shorts.glb`, the upper part of the pants, with its edge, in `sports.glb`.
- Two pieces that can't be worn together are kept apart by `goWith`. Nothing with pouches goes under a skirt.
- To divide a mesh without changing how it looks, use `apart` in `build.py`. It only moves triangles into another mesh.

### 2. A short top (`sports.py`)

- Every other bottom needs an upper edge for it: `sports.band` makes one that lies on her skin, and `is: ['short']` shows it. Under a longer top these edges would come through.
- Around the hem and the waistband everything has the weights of her trunk, so nothing slides against anything else when she bends.
- Cloth below a waistband that can be seen has to hold on to it (`rig.waisted`, `held` in `rig.shorts`): raised thighs pull it up in front, and in a squat it would climb over the band. So the pants have their upper part (`pants_top`, down to the crotch) twice: as it is under long tops, and held (`pants_waist`). The weights differ only above row 870 and the parts meet below row 871, so the seam can't open. Keep it that way. If the hold ends too high, the cloth climbs over the band again; if it ends too suddenly, long triangles at the groin turn over and show as dark spikes when she spreads her legs.
- A second layer, such as the black one, is the same shape a little further in (`shift`) with wider cuts, and only exists where it can be seen (`rim`).
- Cloth over the armpit needs soft weights (`vest` in `build.py`), or the armhole gets corners when she lifts her arms.
- Behind her arms, between rows 515 and 575, back and arm are joined by a web of skin that runs right through the place where the edge of an armhole lies. When she lifts an arm it folds over that edge by a few millimetres, which looks right. In front it must not: `webbed` holds the skin under the camisole to the cloth, and well past its edge.

### 3. Things that lie on clothes (`shorts.py`)

- Straps are a `strip` between two edges on the surface below them. They take their weights from that surface (`like`), so they need a shape of their own for each surface that is much different. The camisole and the sports top share one.
- Buckles, clips, rings and the belt's buckle are stiff: all their points have the weights of one place (`stiff` in `build.py`). Choose a place that moves like the middle of the part. A buckle next to a sleeve or an armpit gets pulled into the fold there: the upper ones on the T-shirt sit 25 units higher than on the sheet, the only height that stays clear of it.
- What hangs below a belt follows the cloth it lies on, not the belt: the rings vanished in the shorts with every bent leg until they did.
- On the T-shirt the straps lie up to 9 units further in than on the sheet (`beside_sleeves`), or its sleeves fold over them when her arms come forward.
- Under a belt cloth keeps to her hips (`belted` in `rig.py`), and between the legs in front partly (`held`), or a squat pushes it up over the belt.
- A strap that ends at a clip goes a little way into it.
- Give everything that lies on clothes `over: true` in `model.ts`. Drawn shapes are pulled towards the camera, further the smaller she is on the screen, and a strap is thinner than that: at 400 pixels body height the folds of the shirt covered it.

### 4. Pouches (`pouches.ts`)

- Each hangs on a bone of its own (`pouchL`, `pouchR`, in the shorts' file) at its upper edge. A raised thigh tilts it outwards, by at most 0.85 radians. Beyond that it goes into the thigh: a pouch that stands out like a tray looks worse.
- Hands and forearms that come near are moved outwards, for as long as she wears a piece with `pouches: true`. `POUCH` is the box they keep off, `ARM` how thick an arm is, `GLOVED` the same in gloves with their cuffs. `tests/layers.test.ts` checks that the box is where the modelled pouch is.

### 5. Check it

`through.ts --dress none` finds what comes through between skin, tops, bottoms, belt and suspenders, and arms in the pouches:

```
node scripts/dancer/through.ts --dress none --top sports,tee,none --bottom shorts --part poses
node scripts/dancer/through.ts --dress none --top sports --bottom none,pants --fps 20 --where
node scripts/dancer/through.ts --dress none --top tee --bottom pants,shorts --shoes boots --gloves gloves
```

- It compares each layer with those over it (`LAYERS` in `live.ts`). A new kind of piece has to be added there.
- `unseen` means that something else is in front from every side.
- `suspenders up to … further off than at rest` is how far straps lift off what they lie on.
- Before you trust a new pair, move one of the two by hand (`position` of its geometry) and see whether the tool finds it.
- Fingers are left out between skin and gloves: they go in and out of theirs when they bend, and look right doing it. Look at the hands yourself.
- `--shoes` and `--gloves` work with a dress too.

## Shoes and gloves

The boots and the gloves are the examples. Read [New piece of clothing](#new-piece-of-clothing) first.

### 1. Pairs

- Everything is modelled once, for the foot or hand on the left of the front view. `twin` in `build.py` adds the reflection at the very end, with the weights of the bones on the other side (`rig.OTHER`).
- Compare both hands and both feet. The first glove on her left hand was torn to pieces, because the names of the finger bones have a number after the `L` and weren't swapped.

### 2. Shoes (`boots.py`)

- **Tables hold level heights.** The sheet draws feet from above; see "Drawings contradict themselves". `?turnaround&at=0,0,1290,8&up=12.5` shows them as the front view does.
- **Weights:** `shoe` for low shoes. A shaft needs `rig.boot`: its upper edge stays with the leg, and it bends in the creases above the foot, further up than her skin does. Laces, tongue and lines take the same weights.
- **Under long pants** a shaft as wide as on the sheet comes through the hem. `slimmer` pulls it in, cuts off what nobody sees (`HIDDEN`), and the trait `long` swaps it in. The two shapes are the same at `SPLIT`, so the part below it exists only once.
- **The sole** never comes closer to the floor than 0.4 mm, in all poses and moves. Its profile is grooves from side to side. On the underside they have a darker colour of their own: without it a boot seen from below, as in `tuckJump` from behind, has a plain slab for a sole.
- **Laces** are cords with a thin outline of their own (`ink=.65`), so their crossings stay apart.
- **Ribs on a sock** are drawn lines, not shapes. Socks and laces have the second tone.

### 3. Gloves (`gloves.py`)

- **Her wrist never bends** in the game; it only turns round the axis of the forearm. So leather, cuff, lower band, plate and studs are stiff on the hand bone. Only the thumb bends, and the upper band has the weights of her skin.
- **Each finger is a tube of its own**, stiff on the finger's first bone. Its upper end starts inside the glove, so no gap opens in a fist and nothing has to fold over the knuckles.
- **What lies on the back of the hand follows it.** The plate takes its curve from the glove's own section; before that it hovered at its corners.
- **The skin under it** is `skin_hands`, cut out with `apart` 4 units behind each edge of the glove (`beneath`), so skin always reaches under the leather.
- Look at all four shapes of the hand, both hands, from the back, the palm and the side: `?only=neutral,powerFists,point,victory&zoom=9&bone=handL&yaw=90`.
- Things she touches have to know that a hand in a glove is thicker, as `pouches.ts` does.

## New dress or skirt

Read [New piece of clothing](#new-piece-of-clothing) first. This is what is different. The sundress is the example for all of it.

### 1. Shape and print (`dress.py`)

- It is not a closed solid but a grid round her body, by angle and row, with an outer and an inner side. `TOP` and `SKIRT` are tables of row, half width, front and back; `VALLEYS` says where the skirt folds inwards.
- **A ring of points on every row of bones** (`SKIRT_ROWS` in `rig.py`), outside and inside. Cloth only bends there, and without them the inner side comes out in front of the outer one.
- Flowers, folds and seams are not triangles but flat shapes, given at their place on the sheet. The game paints them into one picture (`print.ts`), so they bend with the cloth and need no triangles. All lines of a skirt belong there: a line of its own would show through the cloth in front of it.
- Bows and straps are ribbons. Bows are stiff: a shoulder bow moves as a whole with the place of its knot, the loops at the waist with her waist, and only the loose ends with the skirt.
- An inner side that shows needs the colour `LINED` in `build.py`, or its outline comes out in front of it.

### 2. Bones (`rig.py`)

- A skirt hangs on twelve chains with a bone on each row in `SKIRT_ROWS`. They travel in the dress's file (`OWN['sundress']`). `skirt` gives each point the nearest two chains and rows.
- The chains run along the **inner** side of the folds (`dress.inside`), so whatever they keep out stays out of all the cloth.

### 3. In the game

1. `wardrobe.ts`: `skirt: true`, and in the colours `accent` for the flowers. Dark cloth needs `ink`, or the contour can't be seen on it.
2. `skirt.ts`: an entry under the id of the piece. Start with the sundress's.
3. `materials.ts`: the shadow on her legs ends just below the hem of the sundress (`end` under `#ifdef SKIRT`). A shorter or longer skirt needs its own height there.
4. Run `through.ts`, look at all poses, and only then touch the settings.

**What goes with what** is in `wardrobe.ts`, in functions that all code uses. `choose` puts a piece on, `choices` says what a tab offers, `shown` what she really has on:
- A dress hides the top and takes the pants off. What she wears under it is saved apart (`under`), so top and bottom are back when it comes off.
- Any choice in the Top tab takes the dress off, "None" too.
- Colours are remembered for each piece, so pants dyed under a dress are still that colour afterwards.

## New hairstyle

The front is the same in every hairstyle: fringe, stray lock and eyebrows are part of her. A hairstyle starts at the temples. It is a function in `hairstyles.py` that fills a `Look`.

The order that worked: hair on the head until all three outlines fit, then tails and locks, then lines and light, then bones, and movement last. Compare after each step.

### 1. Hair on the head

`s.shell(on_head(TABLE), HEM, EDGE, bind, tone)`:

| Part | Meaning |
|---|---|
| `TABLE` | Row, half width, front column, back column, column of the widest point. Copy the nearest: `TIGHT` combed back, `BOB`, `SWEPT_L`/`SWEPT_R` when her sides differ, `HALF` over `LOOSE` for two layers |
| `HEM` | Lower edge: angle and row, from `H.LONG` (behind the ear) to 180 |
| `EDGE` | Front edge behind the ear, from `behind_ear(table, [(row, side column), …])` |
| `tone` | Where shadow lies, by angle and row |

`sides(s, shape)` adds slim locks beside the face when the ears show. `nape_hairs(s)` adds loose hairs at the neck.

### 2. Tails and locks

- `s.tail(Loft(marks), bind, tone)` is a bundle along a curve. Each mark is `(x, row, side column, half width sideways, half depth)`. `mirror=True` makes the other side too.
- `s.lock(edge1, edge2, thickness, direction, bind)` is a pointed lock between two edges. Let its root sink in (`sink`) and its outline fade in (`fade`), or it looks glued on.
- `s.tie(loft, u, radius)` is a hair tie; `u` runs from 0 to 1 along the tail.
- **Make locks wide.** One that looks right from the front is a stick from behind.
- **Braids are leaf shapes** in turns left and right that dive under the next one. Three strands that really twist look wrong at this size.
- `s.locks` borrows locks from the long hair by name, as the half-up does. `s.closer` moves them towards the middle, by row.
- A tail takes about 8 to 14 marks. Compare from the side and from behind, not only from the front.

### 3. Lines and light

- `s.stroke(view, points…)` draws on the head, `s.vein(loft, angle, from, to)` along a tail, `s.gleam(…)` a patch of light, `s.hem(…)` an outline where one layer ends on another.
- `s.shine` is how far round the head the band of light goes, in degrees.
- Shadows are stored as a field whose edge is at 0.5. Use `shadow(distance, softness)`; don't store half tones.

### 4. Bones and movement

1. In `s.chains`, list the joints of each chain from root to tip as `(x, row, side column)`: 3 for a short end, 5 to 7 for a long tail. Put them inside the hair.
2. Every part says what it hangs on (`bind`):

   | `bind` | Moves with |
   |---|---|
   | `'head'` | The head |
   | `'side'` | The locks beside the face |
   | `'long'` | The seven chains of the long hair |
   | `'ring:bob'` | Seven short chains round the head |
   | `'chain:<name>'` | One chain |

3. Chains given for positive x that also exist on the other side go into `PAIRS`. They get `L` and `R` at the end by themselves.
4. In `styled` in `rig.py`: chains that grow out of another chain go into the small table there (`'tuft': 'braid'`). A second bob needs its own shape and rows in the `ring` line.
5. **No chain name may begin with the name of another** (`pony` and `ponyL` clash). That is why the ponytail's side strands are called `strandL` and `strandR`.

### 5. Add it to the game

1. Add the function to `STYLES` in `hairstyles.py` and build with `--only <id>`.
2. `src/dancer/hair.ts`: an entry in `HAIR_MOVES` with the same chain names. Next section.
3. `src/dancer/wardrobe.ts`: an entry in `HAIRSTYLES`, with `shadows: 'crisp'`. Its level and price go into `HAIR` in `src/meta/shop.ts`.
4. `art/dancer/sheets.json`: its drawing, so `compare.ts` can measure it.
5. `tests/strand.test.ts`: its main chain in the last test, which makes sure no two hairstyles move alike.

The style screen, saved games, dev pages and the other tests pick it up from there.

## Physics

Each chain is a row of points held together by links. Every point is pulled towards the place it would rest at. All settings are in `src/dancer/hair.ts` and need no rebuild.

| Setting | Effect | Used so far |
|---|---|---|
| `pull: [root, tip]` | Stiffness. Low looks heavy and slow, high light and quick | 200–460 at the root, 32–200 at the tip; braid 80, 36 |
| `drag` | How soon a swing dies down | 3 lively, 7 calm |
| `hang` | 1 hangs straight down, 0 keeps its angle to the head | 0.7–1; 0–0.3 for ends that grow on another chain |
| `bend` | How far each link may turn, in radians. Stops crumpling | 0.2 braid, 0.26 front locks, 0.4–0.6 the rest |
| `swing` | Extra throw when she changes direction | 0.1–0.2 calm, 0.5–1.1 lively |
| `stretch` | How much longer it gets when thrown | 0.03–0.08, tails only |
| `linked` | Neighbours drag each other along, so an edge sways as one | 22 bob, 30 long hair |
| `lies` | At the back: slides along her back when she bends. In front: how much her chest carries it | 1 long, 0.4–0.75 in front |
| `side` | `'back'` or `'front'` of the shoulders: which way her body and arms push it | |
| `on` | Grows out of another chain | |
| `tip` | Length of the end after the last bone, compared with the link before it | 0.3–1.5 |

A swing takes 2π / √pull seconds; for a whole chain it lies between the values for its root and its tip. Songs have 0.35 to 0.65 seconds per beat, so a tail that swings once in two beats looks best.

- `round(name, …)` makes seven chains, one every 30° round the back of the head.
- `pair(name, uneven, …)` makes left and right differ a little. Without it both swing like one.

**Tune with numbers, then with your eyes:**

```
node scripts/dancer/swing.ts                                        # all hairstyles
node scripts/dancer/swing.ts ponytail --try pony '{"drag":5}' '{"pull":[200,40]}'
```

What the approved "lively" movement measures while she grooves:

| Hair | Length | Tip moves (typical) | One swing |
|---|---|---|---|
| Ponytail | 46 cm | 9.5 cm | 0.88 s |
| Twin tails | 41 cm | 8.3 and 5.4 cm | 0.88 s |
| Bob | 14 cm | 3.1 cm | 0.35 s |
| Braid | 22 cm | 4.8 cm | 0.88 s |
| Half-up tail | 26 cm | 4.7 cm | 0.37 s |
| Long hair | 38 cm | 3.7 cm | 1.00 s |

A fifth of the length is a good typical movement for tails, a tenth for calm hair. Hair should be in front of her face at most 2% of the time.

**What hair bumps into** is a set of balls in `dancer.ts` (`BACK`, `FRONT`, `placeBalls`): head, back or chest, shoulders, arms. A ball that hair touches at rest doesn't push it, so the modelled shape stays (`fit`).

## How a skirt moves

`cloth.ts` works in three steps for each picture:

1. **Goal** (`aim`, `lay`). Where every chain would come to rest in this pose: it hangs, or is lifted outwards just far enough to clear a leg, her hips or the floor. Neighbours follow a lifted chain, so a knee spans the skirt like a tent. When her legs are faster than 2.5 m/s, they also take the cloth along with the goal (`carry`), because springs alone would be too late.
2. **Swing** (`Strand.move`, `Strand.link`). The same springs as hair, pulled towards the goal, with the neighbours linked in a closed circle.
3. **Putting right** (`settle`). Distances between neighbours, lengths, legs, arms, floor and the highest place it may reach. None of it adds speed, or the cloth trembles. Here the cloth is also kept from flying more than 4 cm above its goal (`FLOAT`): without that it stays up in the air when she drops, and a double spin in Fever throws it over her shorts.

`pose` then turns the bones. It has the last word on height, because folds and the cloth between two chains reach higher than the chains.

**The hard limit:** no part of a skirt ever rises above the top of her hips. It is built into steps 1 and 3 and into `pose`, and `tests/skirt.test.ts` checks it for all moves, also at 20 pictures per second and after a jump of the clock. So cloth can't cover a knee that is higher than her hips. Change the pose then, not the cloth: see [Poses in a skirt](#poses-in-a-skirt).

Settings are in `src/dancer/skirt.ts`, and `pull`, `drag`, `hang`, `bend`, `linked` mean the same as for hair:

| Setting | Effect | Sundress |
|---|---|---|
| `gap` | How close neighbours can get and how far apart, compared with the modelled distance | 0.7–1.15 |
| `follow` | Share of a turn that carries it along; the rest it is late | 0.75 |
| `flare` | How far turning opens it, in radians, and the speed that opens it by half | 0.5, 8 |
| `tent` | How steeply it falls from a lifted leg to the next chain | 0.9 |
| `along` | How much cloth near a lifted leg runs along with it | 0.95 |
| `over` | How thick her legs, hips and arms are for the skirt, folds included | |
| `trousers` | How much more over pants | 0.012 |
| `longest` | The longest time it moves on in one picture, in seconds. With less it falls behind her on slow phones | 1/15 |

What it measures: 46 cm from her waist to the hem, which moves 3–4 cm in the groove; one swing takes 0.88 s; a spin opens it to one and a half times its width.

What the shaders do for a skirt (`materials.ts`):
- **Shadow on her legs** (`SKIRT`), by height on the leg as modelled.
- **What it always covers is not drawn**: the top of her shorts (above `COVERED`) and the drawn lines on them. Folded over in a deep bend they would come through the cloth.
- **Flat folds** (`SPREADS`). Where cloth lies level, its folds are pressed to a third, as real ones open there.

**Hands on her hips** are moved outwards until they lie on the skirt (`outside`).

### Poses in a skirt

`IN_SKIRT` in `poses.ts` lists what she does differently in a skirt. Only the fields that differ are given, and the right version is mirrored as usual. They are used as long as she wears a piece with an entry in `skirt.ts`, also when it goes on or off while she holds a pose. Without a skirt nothing changes.

- **Only dances count.** She never fights in a dress: kicks and somersaults would show her shorts, and her legs would come through the cloth. `App.change` puts her earlier clothes on for a fight, and in the menus she dances in a dress even if a fight is picked.
- **Her hips stay above both knees.** Then cloth can hang over them; `tests/skirt.test.ts` checks it. In `floorSlap` that means more bend from the hips instead of a deeper squat, in `tuckJump` feet up behind her instead of knees in front.
- **Give her time.** Every pose in the list takes at least 0.2 s (`slow`), and her feet move with her hips. Moves otherwise reach their first pose in 0.13 s, which no cloth can follow. If a pose only needs that, an empty entry is enough, as for `powerFists`.
- In a pose with hands on her hips, the hands move outwards by themselves until they lie on the skirt.
- The pose has to say the same as before from the front. Put both versions side by side: `/dev-poses.html?only=floorSlap,dropLow` with and without `&wear=sundress`.

### Checking a skirt

```
node scripts/dancer/swing.ts sundress --try front '{"drag":3}'      # how it moves
node scripts/dancer/through.ts                                      # what comes through it, all poses and moves, about a minute for each outfit
node scripts/dancer/through.ts --only kick,spinR --under none --shoes none --every 1
node scripts/dancer/through.ts --song all                           # real dances of all songs, about 16 minutes
```

`through.ts` compares every point of her legs, shorts, pants and hands with the cloth in each pose, without a browser (`live.ts` puts her together in Node). It also lists where the hem is in the floor or too high, and how much of her shorts shows from the front, the side and behind. Check 20 pictures per second too (`--fps 20`), as on a slow phone.

**Moves from a standing start are not enough.** In a song every move follows another one, and in Fever she spins twice. The sundress passed all single moves and still showed her shorts at about fifty places in the songs. `--song` finds such places and lists only what is over the limits.

What counts as good enough: nothing in held poses, in moves at most 5 mm for a tenth of a second, and never more than 5 cm² of her shorts. What is left of that is in [Known small flaws](#known-small-flaws).

## Limits

`tests/dancer.test.ts` enforces them:
- **65,000 triangles** for the heaviest mix. It is at 64,801 now: half-up, T-shirt, shorts, boots, gloves. There is no room left for another slot.
- **2 MB** for `dancer.glb` and one hairstyle, which everyone downloads. It is at about 1.8 MB.
- **0.35 MB** for a piece with its own file. The sundress has 0.34, the shorts 0.35 (3 kB below the limit), the boots 0.32, the sandals 0.20, the sports top 0.26, the gloves 0.14.

So a new piece is free as long as it stays below the heaviest one in its slot:

| Slot | Triangles, with lines |
|---|---|
| Hairstyle | 18,200 |
| Top, or a dress with its bows, its lines and the skin it leaves bare | 9,500 (the sundress has 9,342, the T-shirt 8,700, the sports top 8,300) |
| Bottom, with everything on it and the skin it leaves bare | 10,500 (the shorts have 10,377, the pants 8,100) |
| Shoes, with socks | 9,500 (the boots have 9,080, the sneakers 8,100) |
| Gloves | 5,500 (4,956, but they hide 1,428 of her skin) |

A dress costs 0.8 to 1.7 ms more than a T-shirt in each picture on a desktop computer, nearly all of it computing the skirt. To compare times, let both outfits take turns in one page: the graphics card changes its speed by itself, and in two separate runs the same difference once came out as 3.4 ms.

Everything else should cost **at most 5%** more than T-shirt, pants and sneakers. Time for a whole picture with the stage, on a desktop computer:

| | Drawing calls | 1080 × 1920 | 540 × 960, processor slowed down 4 times |
|---|---|---|---|
| T-shirt, pants, sneakers | 64 (95 before meshes were joined) | 9.2 ms | 11.9 ms |
| Sports top, shorts, boots, gloves | 70 (142) | +0.1 ms, 1% | +0.5 ms, 4% |
| T-shirt, shorts, boots, gloves | 71 (132) | +0.4 ms, 4% | +0.4 ms, 3% |
| Sundress, pants, sandals | 66 (104) | +1.7 ms, 18% | +6.8 ms, 57% |

Two runs of the same outfit differ by up to 3%.

### How she is drawn

Each mesh appears three times: as itself, in the reflection, and most as an outline. The graphics card is asked for each of them, and asking takes longer than drawing the triangles. That is why `joined.ts` puts meshes together. There are four groups: fixed colours, lines in fixed colours, colours that players choose, and lines in those. Each point knows which mesh it is from (`part`), and the shader looks its colours up in lists.

- All meshes she has been given stay in the group. Choosing clothes only changes the list of triangles, and choosing a colour only changes a value.
- **A mesh in `DYED` or `LOOKS` joins a group by itself** and costs no drawing call. Three kinds are still drawn alone, for three calls each: hair, printed cloth, and what lies on top of folds (`over`). Use `over` only where it is needed.
- A group has room for about 40 meshes: the lists have to fit the 224 values that the weakest graphics cards take. The largest group has 22.
- All clothes share one skeleton. A file brings its bones along, and the skeleton grows.

To save triangles, start with what nobody sees: hair under the fringe (`front` in `shell`), hidden parts of lower layers (`top`), rings of ties and cords, points along drawn lines (`step`). Compare at 6× zoom before and after.

## Checking

Every tool starts its own server and browser (Microsoft Edge, or `BROWSER_CHANNEL=chrome`). They need `ffmpeg`.

| Tool in `scripts/dancer/` | Answers |
|---|---|
| `compare.ts <folder> hair [bob] [--widths]` | How well does the outline match the sheet? Also writes sheet, model and difference next to each other. `--skip "front 0,1150,700,1400"` leaves out what isn't modelled yet |
| `shots.ts out.png "<page>"` or `--close 4 "hair=bob\|90"` | What does it look like, whole or close up? |
| `swing.ts` | How does the hair move, or a skirt? |
| `through.ts` | Does anything come through the skirt, does it touch the floor or show her shorts? With `--dress none`: do other clothes come through each other? |
| `same.ts <commit> <folder> "turnaround"` | Did I change something I didn't mean to? Not with `?dance` alone: that page runs live and differs from itself by 9%. `?dance=spinR` stands still |
| `grid.ts`, `fit.ts` | Where is something on the sheet? |

Test pages, with the dev server running, all under `/dev-poses.html`:

| Page | Shows |
|---|---|
| `?` | All poses. `&only=squat,kick`, `&yaw=90`, `&zoom=5&bone=handL` |
| `?turnaround` | The sheet's views. `&over` lays the sheet over them. `&at=33,0,440,4` is one view close up, `&up=12.5` looks down in it |
| `?dance` | All hairstyles dancing. `?dance=spinR,kickL` shows moves as rows of pictures |
| `?colours` | All colours. `?colours=tee` for one piece |

`/dev-moves.html` (`npm run moves`) plays every animation, from any angle and frame by frame, in any clothes.

On all of them, `&wear=tee:navy,pants,none` and `&hair=bob:pink` choose what she wears. With a dress it is `&wear=sundress:sky,none,sandals`; the second is what she has under it. Gloves are a fourth value that can be left out: `&wear=sports,shorts,boots,gloves:sky`.

### Before calling a piece or hairstyle done

1. **Likeness.** `compare.ts`. Aim for 90% in the views that agree with each other.

   | Now | Front | Side | Back |
   |---|---|---|---|
   | Her, without clothes over the camisole and shorts | 96.5% | 91.0% | 95.2% |
   | T-shirt, pants, sneakers | 96.8% | 91.6% | 95.4% |
   | Sundress, sandals | 96.2% | 91.6% | 95.1% |
   | Sports top, shorts, boots, gloves | 96.1% | 90.1% (her far leg is drawn further forward) | 95.6% |
   | Ponytail | 76.8% (sheet contradicts itself) | 88.0% | 90.1% |
   | Twin tails | 94.5% | 84.5% | 94.1% |
   | Bob | 94.2% | 90.3% | 95.1% |
   | Braid | 91.7% | 82.8% | 91.1% |
   | Half-up | 91.5% | 85.7% | 93.4% |

   Outlines don't see folds, shadows or lines. Always look at the pictures too.
2. **All 36 poses** from the front, 50° and the back. The hard ones: `squat`, `dropLow`, `floorSlap`, `slump`, `tuckJump`, `archer`, `clapUp`, `runA`.
   Look at them small as well (`?cols=9` or a narrow window), as on a desktop screen. Up close everything can be right and small it still flickers.
3. **The wildest moves** as rows of pictures, for hair: spins, star jump, kick, windmill, floor slap.
4. **Mixes.** Each piece with everything else off, and hair with and without the shirt. A dress with every hairstyle, with and without pants, and with all shoes.
5. **All colours**, also with `&fever`.
6. **Nothing else changed.** `same.ts` with the last approved commit has to say 0.000%.
7. **In the game**, phone and desktop size: title, style screen, song list, play, Fever, fail, results.
8. `npx tsc --noEmit`, `npm test`, `npm run build`, `npm run e2e`.

## When something looks wrong

### Shapes and surfaces

| You see | Reason | Do this |
|---|---|---|
| Dark triangles on a surface | Thinning folded a triangle over | `untangle` handles it. It damages the shorts' hem, so they are left out |
| One half is patchy | A shape that only describes the left half was used on the right | Use `both(field)`, which works with −\|x\| |
| Arms break into shards | Thinning was guided by weights | Plain ratio and a higher triangle count |
| A hole after cutting | Both copies of a double triangle were removed | Keep one (`thin` does) |
| Openings show a dark patch from behind | Triangles without outline still show from inside | `rimOf` in `joined.ts` drops them; give the inner side `ink=0` |
| Dotted seam above the ear | The hair's back edge starts in front of the ear | `behind_ear` keeps it at `H.LONG` |
| Tan patches at the temples | Normals of tucked-in hair point down | `crown(v)` as normals |
| Crumbs of cloth in a crease | A cut left tiny islands | `largest` keeps the biggest part |
| Cloth climbs over the waistband in a squat | Raised thighs pull it up in front | Hold it there, see "A short top" |
| Faces of a strap are missing | They look the wrong way | `facing(v, f, n)` turns them to their normals |
| A stiff part hovers over a rounded surface | It is flat | Take its curve from the surface below, as `plate` in `gloves.py` does |
| A profiled sole is a plain slab from below | Straight from below only colour shows its grooves | A darker tone for them there, as in `sole` in `boots.py` |

### Lines and shadows

| You see | Reason | Do this |
|---|---|---|
| A line jumps between strands | The ray hit another lock | Lines longer than 18 units per step are dropped; move the points |
| A line is missing | No surface there; see the log | Loose strands take no lines. Draw on the mane, or use `vein` |
| Hem or edge line is dashed | Flat lines vanish at a shallow angle | `cord` in the piece's own mesh, with `ink=0` |
| A strap has gaps, but only when she is small | Folds of the cloth below are pulled in front of it | `over: true`, see [Things that lie on clothes](#3-things-that-lie-on-clothes-shortspy) |
| Holes in a shadow patch | Too few points, or too close to the surface | Smaller `step`, more `lift` |
| Stray shadow patches on hair | Shadow wedges reach too high | Lower them and draw fine strands instead |
| Glowing patches on cloth | Stage light catches stretched or hanging surfaces | `materials.ts` already limits it for cloth; check `facing` there |

### Movement

| You see | Reason | Do this |
|---|---|---|
| A glove or shoe is right on one side and torn to pieces on the other | A bone without its partner in `rig.OTHER` | Print the names there; the swap has to find `L` and `R` before a number too |
| A boot comes through the hem of long pants | Its shaft is as wide as on bare legs | A slimmer one with the trait `long` |
| Hem lifts with raised arms | Cloth follows the arm too far down | Limit it by row, as `upper` does for cloth at 540–590 |
| One layer is pulled out from under another | Different weights in a deep bend | `like`, or let it follow later, as the seat does |
| Skin of the armpit is pulled into strips, or folds inside out | Arm and chest weights change within one triangle | `skin_bare` for that top. Smooth along the surface, only on the side of the arm that faces her body, and never by position |
| Lower piece comes through the upper | Points sit too close | Same weights where they overlap, or hide the lower one |
| Hair trembles | Something adds speed | A limit that moves a point must also move its previous position (`old`) |
| Hair crumples after a big move | Neighbouring chains fly apart | `linked` |
| Back shows through hair when she bends | The shortest way out of a ball was through her chest | Balls push backwards then, and `lies` |
| Shirt pokes through the back hair | Balls fit bare skin | `thick` of the piece |
| A buckle or clip sinks into cloth | It moves like a place that the cloth beside it doesn't follow | Another place for `stiff`, or another height. See [Things that lie on clothes](#3-things-that-lie-on-clothes-shortspy) |
| An armhole gets corners when an arm is raised | Cloth copies the sharp divide between arm and chest of `rig.upper` | `vest` in `build.py` |
| A knee or thigh is wrung out, or flips over in one frame | Its roll came from a direction that the bone can point in itself | Both leg bones turn around one `hinge` (`dancer.ts`), and `kneeOf` in `joints.ts` turns the way a knee points along with the leg |
| A foot in the air is twisted against the leg | Yaw and toe of a pose are meant for the floor | `hangFoot` keeps it within what an ankle can do (`ANKLE`). For a flexed or pointed foot change `toe` in the pose |
| An elbow snaps through to the other side | Two poses in a row point it opposite ways | `turnElbow` takes it round behind the arm. Poses that follow each other look best less than 120° apart |
| Knees go into her chest when she lands | Her hips drop before her feet do | Feet lead in a `land` pose |
| Cloth climbs over the belt in a squat | It follows the thighs right from the belt on | `belted` and `held` in `rig.py` |
| Dark dashes on a skirt | A drawn line under it, which lies in front of its surface | Leave it out under a skirt, see `COVERED` in `materials.ts` |
| Knees or shorts come out of a skirt in one pose | Her knees are as high as her hips, or she gets there too fast | Another pose, see [Poses in a skirt](#poses-in-a-skirt). Tricks in the cloth and the shaders were tried and taken out again |
| A skirt moves differently on slow and fast screens | Something is counted for each picture instead of over time, or twice: her turning was once also taken for speed of her legs | The test "moves alike on slow and fast screens" catches it; do the sum in her own turned space, as `carry` does |
| Faster code moves the skirt differently | Skipping what is "far away" too generously | Compare the movement before and after; `NEAR` in `cloth.ts` at 0.16 was too little |
| Two hairstyles feel the same | Same weight, different shape | The last test in `strand.test.ts` catches it; change `pull` and `drag` |

### Building and testing

| You see | Reason | Do this |
|---|---|---|
| `Cannot read properties of undefined` while loading | A mesh has the name of a bone | Rename it, as `headskin` |
| Export fails for a hairstyle | A mesh hangs on a bone that isn't in the file | `export` adds all used bones; keep that |
| Face is upside down or has grey rims | Texture settings | `flipY = false`, premultiplied alpha |
| The game shows the old shape | The build was cut off | Read the log to its end. Give a first build a few minutes |
| Audio tests time out | The computer is busy | `npx vitest run tests/audio.test.ts --testTimeout=60000` |
| Outline match is far too low | Neighbouring drawings or a hinted shirt were counted | Narrow `box` and `rows`, or set `greyBelow` in `sheets.json` |

Two more traps in measuring: colours can't tell hair from skin on the sheets, since shadows in blonde hair are nearly skin. And the stray lock on top is left out of the hair numbers (rows start at 214), because it is the same everywhere.

## Decisions so far

- Ready-made colours, about ten for each piece. The first one is always the sheet's.
- Every piece can come off. Under it she wears the camisole and shorts of the first sheet.
- Hair colour is one choice for all hairstyles, and the eyebrows follow it.
- Movement is lively: clear swings on the beat, a bit more than real hair.
- Long blonde hair, light grey shirt, dark grey pants and brown sneakers are what everyone starts with.
- Only the hairstyle she wears is downloaded at the start, and of the clothes only what everyone starts with and what she wears.
- A dress takes the pants off, but they can go back on under it. The waist bow of the sundress is only in front. The flowers follow the colour of the dress, the soles that of the sandals.
- No picture from below, and no skirt ever above her hips.
- The shorts take the T-shirt in, so belt, pouches and clips can be seen. With long pants it hangs loose. The suspenders belong to the shorts and go over any top.
- Shorts are not offered under a dress.
- The second tone comes with the main one: the edge of the sports top, the leather of the shorts, laces and socks of the boots, the bands of the gloves. Metal is always metal, and the soles of the boots keep their colour.
- Gloves and boots go with everything, a dress too. Long pants hang over the boots, and the socks only show on bare legs.
- New players have no gloves, and neither does an outfit saved before there were any.

## Known small flaws

- Right after a floor slap, long hair folds over itself for a moment. Only visible from behind.
- In the deepest crouches the shirt's hem cuts slightly into the pants, and there is a faint glow at the hips.
- At 6× zoom there are tiny dark specks at the heels.
- In the fastest swings, tiny brown flecks appear in the hair.
- Sundress: in a floor slap, up to 4 mm of her thighs, shorts or pants lie in the cloth of her lap, in the fold between belly and thigh where nobody sees them. Over pants it is up to 7 mm for 0.15 s in two places in all the songs. In quick moves a hand can touch the cloth by 2–5 mm for a moment, and at 20 pictures per second a hand in a glove by 8 mm for 0.15 s in one place in all the songs.
- With an arm raised, skin behind the armpit lies up to 9 mm over the edge of the camisole (`clapUp`, `hammerUp`) and 6 mm over that of the sports top (`uppercut`).
- Shorts: a thigh that is raised beside a pouch goes into it by up to 37 mm (`kick`, `dropLow`, `floorSlap`, `runningMan`). It looks like a pouch behind her leg. In `pointR` a hand touches one by 10 mm for 0.05 s, in gloves by 13 mm, and in `pointL` by 5 mm.
- Boots under long pants: in `kick` the heel goes through the back of the hem by up to 24 mm, on the side of the cloth nobody sees. Sneakers do the same.
- Gloves: at 15× zoom there is a small jagged crease at the base of the thumb.
- A bent thigh in `dropLow` has a small dark mark at 50°. It is on her skin, with every bottom that shows it.
- Shorts: in a floor slap seen straight from behind, the seat folds under the belt and shows a dark patch. Pants and cream shorts have the same fold.
- Suspenders: where her arms come far forward they end at the crease between chest and sleeve. With raised arms they stand up to 38 mm further off her shoulders.
- Suspenders on bare shoulders: in `elbow` and `slump` skin comes over the outer edge of an upper buckle by up to 7 mm.
