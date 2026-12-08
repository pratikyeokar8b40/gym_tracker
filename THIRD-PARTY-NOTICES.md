# Third-party notices

## body-muscles

The realistic muscle contour geometry used by the exercise anatomy map
(`src/client/components/anatomyPaths.ts`) is adapted from the `body-muscles`
package.

- Source: https://github.com/vulovix/body-muscles
- Copyright 2024 Ivan Vulović
- Licensed under the Apache License, Version 2.0

The full license text is included in [`LICENSES/Apache-2.0.txt`](LICENSES/Apache-2.0.txt).
The path ids and contour data were reformatted into a TypeScript module; the
muscle names and shapes are unchanged.

## ExerciseGymGifsDB

Optional animated movement GIFs for 133 exercises are linked from the
ExerciseGymGifsDB static API, served through jsDelivr. Only the `gifUrl` string
is stored in `public/exercises.json`; no GIF files are stored in this repository
or in the app database.

- Source: https://github.com/JahelCuadrado/ExerciseGymGifsDB
- API base: https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0
- GIFs belong to their respective authors. The dataset repository provides only
  an organisational API layer and grants no rights to the media.

## free-exercise-db

Exercise names, instructions and start/finish photo paths come from
`yuhonas/free-exercise-db`, licensed under the Unlicense. Photos are loaded
from its jsDelivr CDN and are not stored in this repository.

- Source: https://github.com/yuhonas/free-exercise-db


## Nutrition datasets

- **ifct2017** (Indian Food Composition Tables 2017, NIN/ICMR) — Indian raw ingredients and staples.
- **Open Food Calories** & **Sangat Food DB** — cooked Indian dishes and household serving sizes (katori, piece, serving).
- **Open Food Facts** (`world.openfoodfacts.org`) — open-data packaged product barcodes and macros cached in `nutrition_cache` on demand.
- **USDA FoodData Central** (`api.nal.usda.gov`) — optional read-through nutrition fallback cached in D1 `foods` when `USDA_API_KEY` is configured.
