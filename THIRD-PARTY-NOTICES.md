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
