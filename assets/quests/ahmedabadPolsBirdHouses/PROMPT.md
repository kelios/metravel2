# Original artwork Ahmedabad #4883

Общие правила: `docs/ICON_ART_PROMPTS.md` (illustration preset, обложка квеста).

Updated 25.12.2026 after quality-review-2.md. Story: a carver has to make a lattice for a town house and collects things that somebody made or left for another: a passer-by, a daughter, a guest, a sparrow. The last find is a bird tower in an old quarter (pol).

**Style, all images.** Original walking-travel editorial watercolour, landscape 3:2, mobile center-safe, broad daylight, no text, letters, logos, watermarks or readable signs. No third-party photos.

**City must be recognizable.** A narrow Ahmedabad pol: tall old houses wall to wall, carved Gujarati façades with small shuttered windows and pierced lattices, a chabutro (raised bird feeder) and small birds. Accurate Gujarati architecture, not Rajasthani palaces or a Mughal imperial skyline.

**Forbidden answer details, in every image:** any clock or clock face; a statue under a canopy and the columns of such a canopy; the three-arched gate or arches of different width; books, textbooks and book stalls; large carved wooden brackets under balconies, wood samples or planks; a shoe, slipper or sandal lying apart, and the seated statue of the poet.

**Respect.** Residents are anonymous distant figures. No worshippers, temple or mosque interiors.

1. **Cover.** A sunlit pol lane between carved façades seen from a distance. In the middle a pale-green chabutro on a single post, with a flat top and sparrows around it; the feeder is generic, not a portrait of the one at Lambeshwar, and the small uprights under its roof are only hinted at behind the birds. In the foreground, at the quiet edge of the lane, an anonymous carver seen from behind holds an open album with an unfinished lattice drawing. Balconies stay flat and in shade, without visible supports.
2. **Scene, workshop.** The carver's table in gentle daylight: an open album, drawing paper with a flowing lattice pattern that repeats no real façade, pencil, compasses and a string. No carved pieces, wood samples or books; a sparrow on the window sill.
3. **Scene, the quarter.** A narrow pol street opening into a small square, neighbours talking at a distance, birds in the air, unidentifiable traditional façades. No statue, clock, stalls or footwear set apart.
4. **Finale, a separate original scene.** The finished lattice in a town-house window with sunlight falling through it; one opening in its lower corner is left empty and a sparrow flies through it. No answer details in the pattern.

Finale poster comes from the finale scene; 18 s silent animated montage, 3×6 s gradual cropped pans, H264 1280×720 faststart, under 8 MiB and 2.5 Mbps, no audio, no title overlays; exact policy validation and inspection of 3 timepoints.

## Точные промпты

Фактические задания генерации, служебные строки о сохранении файла убраны. Правки вторым проходом идут отдельными пунктами.

### ahmedabad-pols-bird-houses-cover

```text
PROMPT:
Updated 25.12.2026 after quality-review-2.md. Story: a carver has to make a lattice for a town house and collects things that somebody made or left for another: a passer-by, a daughter, a guest, a sparrow. The last find is a bird tower in an old quarter (pol).

**Style, all images.** Original walking-travel editorial watercolour, landscape 3:2, mobile center-safe, broad daylight, no text, letters, logos, watermarks or readable signs. No third-party photos.

**City must be recognizable.** A narrow Ahmedabad pol: tall old houses wall to wall, carved Gujarati façades with small shuttered windows and pierced lattices, a chabutro (raised bird feeder) and small birds. Accurate Gujarati architecture, not Rajasthani palaces or a Mughal imperial skyline.

**Forbidden answer details, in every image:** any clock or clock face; a statue under a canopy and the columns of such a canopy; the three-arched gate or arches of different width; books, textbooks and book stalls; large carved wooden brackets under balconies, wood samples or planks; a shoe, slipper or sandal lying apart, and the seated statue of the poet.

**Respect.** Residents are anonymous distant figures. No worshippers, temple or mosque interiors.

**Cover.** A sunlit pol lane between carved façades seen from a distance. In the middle a pale-green chabutro on a single post, with a flat top and sparrows around it; the feeder is generic, not a portrait of the one at Lambeshwar, and the small uprights under its roof are only hinted at behind the birds. In the foreground, at the quiet edge of the lane, an anonymous carver seen from behind holds an open album with an unfinished lattice drawing. Balconies stay flat and in shade, without visible supports.

Composition: main subject left or centre, calm upper right corner, main subject top at least 15% below the top edge, nothing important in the lowest 10%.

STRICT, the previous attempt failed on these points: house walls on both sides are FLAT, with shuttered windows and lattices set flush into the wall; NO projecting balconies, NO bay windows, NO brackets, corbels or any supports under anything. The upper right quarter is plain clear pale-blue sky, with no leaves, branches or roofs in it. The bird feeder is a plain flat pale-green tray on one post, no uprights or struts visible between post and tray. The carver holds a plain sewn drawing album, no spiral binding.
```

### ahmedabad-edit

```text
Edit ONE existing image with the image_gen tool. Open and use as the input/reference image: .codex-temp/quests-plan/ahmedabad-pols-bird-houses/art/cover-v1-brackets.png . Save the resulting PNG, landscape 1536x1024 (3:2), exactly at .codex-temp/quests-plan/ahmedabad-pols-bird-houses/art/cover.png (overwrite). Do not edit, create or delete any other file, do not run git, do not read other project files. After saving, print the file path and its pixel size.

PROMPT:
Keep the same picture: same watercolour style, same sunlit narrow Ahmedabad pol lane with tall old houses standing wall to wall on both sides, same carver seen from behind with a drawing of an unfinished lattice, same pale-green bird feeder with sparrows, same distant walkers and light. Change only this:
1. Remove every projecting balcony, bay window and overhanging window box, together with all brackets, corbels and carved supports below them, on both sides of the lane. Put flush shuttered windows and flush pierced lattices in the flat wall instead. No supports of any kind under anything, no thick column capitals beside doors.
2. Remove the branches and leaves in the upper right corner: that corner is calm clear pale-blue sky, the houses on the right stay tall but end below it.
3. The feeder is one plain post with a simple flat pale-green top; no struts or small uprights between post and top.
4. The drawing album is a plain sewn album without spiral binding.
No text, letters, numbers, signs, clocks, books, statues, arches, shoes or logos.
```

### ahmedabad-pols-bird-houses-scene-workshop

```text
PROMPT:
**Style, all images.** Original walking-travel editorial watercolour, landscape 3:2, mobile center-safe, broad daylight, no text, letters, logos, watermarks or readable signs. No third-party photos.
**City must be recognizable.** A narrow Ahmedabad pol: tall old houses wall to wall, carved Gujarati façades with small shuttered windows and pierced lattices, a chabutro (raised bird feeder) and small birds. Accurate Gujarati architecture, not Rajasthani palaces or a Mughal imperial skyline.
**Forbidden answer details, in every image:** any clock or clock face; a statue under a canopy and the columns of such a canopy; the three-arched gate or arches of different width; books, textbooks and book stalls; large carved wooden brackets under balconies, wood samples or planks; a shoe, slipper or sandal lying apart, and the seated statue of the poet.
**Respect.** Residents are anonymous distant figures. No worshippers, temple or mosque interiors.

**Scene, workshop.** The carver's table in gentle daylight: an open album, drawing paper with a flowing lattice pattern that repeats no real façade, pencil, compasses and a string. No carved pieces, wood samples or books; a sparrow on the window sill.

No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.

STRICT, the previous attempt failed on this. Use image editing with .codex-temp/quests-plan/ahmedabad-pols-bird-houses/art/scene-workshop-v1-brackets.png as the input: keep composition, people, birds, light and palette. Change only the facades: remove EVERY projecting balcony and bay together with all supports under them, on every house including distant ones. No brackets, corbels, struts, consoles or carved supports anywhere. Walls stay flat, with shuttered windows and pierced lattices set flush in the wall. Bird feeders stay on a plain single post, without carved supports under the platform.
```

### ahmedabad-pols-bird-houses-scene-quarter

```text
PROMPT:
**Style, all images.** Original walking-travel editorial watercolour, landscape 3:2, mobile center-safe, broad daylight, no text, letters, logos, watermarks or readable signs. No third-party photos.
**City must be recognizable.** A narrow Ahmedabad pol: tall old houses wall to wall, carved Gujarati façades with small shuttered windows and pierced lattices, a chabutro (raised bird feeder) and small birds. Accurate Gujarati architecture, not Rajasthani palaces or a Mughal imperial skyline.
**Forbidden answer details, in every image:** any clock or clock face; a statue under a canopy and the columns of such a canopy; the three-arched gate or arches of different width; books, textbooks and book stalls; large carved wooden brackets under balconies, wood samples or planks; a shoe, slipper or sandal lying apart, and the seated statue of the poet.
**Respect.** Residents are anonymous distant figures. No worshippers, temple or mosque interiors.

**Scene, the quarter.** A narrow pol street opening into a small square, neighbours talking at a distance, birds in the air, unidentifiable traditional façades. No statue, clock, stalls or footwear set apart.

No text, letters, digits, signs, logos or watermarks. Nothing important in the lowest 10%; safe for a centred 16:9 crop with a slow 1.15x zoom.

STRICT, the previous attempt failed on this. Use image editing with .codex-temp/quests-plan/ahmedabad-pols-bird-houses/art/scene-quarter-v1-brackets.png as the input: keep composition, people, birds, light and palette. Change only the facades: remove EVERY projecting balcony and bay together with all supports under them, on every house including distant ones. No brackets, corbels, struts, consoles or carved supports anywhere. Walls stay flat, with shuttered windows and pierced lattices set flush in the wall. Bird feeders stay on a plain single post, without carved supports under the platform.
```

### ahm-1

```text
Use .codex-temp/quests-plan/ahmedabad-pols-bird-houses/art/cover.png as the reference for the place, for the character if the prompt mentions one, and for the painting technique.

PROMPT:
A quiet lane in the old city of Ahmedabad, warm afternoon. On the left the same master as in the reference, a man of about fifty with short greying dark hair, white shirt and dark red scarf, now seen in three-quarter view from the front, sits on a step and holds a large sketchbook turned to the viewer: on the page a round-patterned carved lattice drawn in ink, completely closed, with no opening. He admires it proudly, a pencil in his hand. On the right on the wall of a house at the same height is a carved wooden birdhouse shaped like a tiny haveli whose front is covered by the same closed lattice. No birds yet.
This is the first frame of an animated storybook scene with a locked camera: a clear stage-like composition, figures large and well separated, faces clearly visible, nothing important in the top 8% and the lowest 14% of the picture. No text, letters, digits, signs, logos or watermarks.
```

### ahm-2

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
A small brown house sparrow has arrived and sits on the top edge of the sketchbook, tilting its head and pointing its beak at the closed lattice. The master looks at it, confused, eyebrows raised.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### ahm-3

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
In the lower corner of the lattice on the drawing there is now a small round opening. On the wall on the right the lattice of the carved birdhouse has the same small round opening in the lower corner, softly glowing. The sparrow is in flight between the sketchbook and the birdhouse, wings spread. The master watches happily, eraser in hand.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```

### ahm-4

```text
This is the next pose of an animated scene with a LOCKED camera. Keep the background, framing, light, colours, painting technique, and the size, place, clothes and faces of the characters exactly the same. Change ONLY this:
The sparrow looks out of the small round opening of the carved birdhouse, chest forward, beak open, proud; two more sparrows sit on its roof. Nothing flies in the air. The master looks at the viewer and smiles, hand raised in greeting.
Nothing important in the lowest 14% of the picture. No text, letters, digits, signs or watermarks.
```
