# Cube Solution

Show a 3×3 or 5×5 cube to your phone or computer camera, then follow a 3D cube that shows each turn until it is solved.

## Use it

1. Press **Start camera** and allow the camera.
2. Turn your cube in front of the camera until all six sides are read. It works out whether it is a 3×3 or a 5×5, and finds it anywhere in the picture, tilted or moving. Keep fingers off the stickers.
3. Hold the cube any way you like and follow the arrow. The 3D cube copies how you are holding it, and each turn is worded from that position. The camera moves on when it sees the turn. If it can't see it, tilt the cube or press **Done**. If you make a different turn, it works out what you did and gives you the way on from there.

To solve just one block, press **Solve one block** and tap it on the 3D cube. Blocks you solve this way stay in place when you pick the next one.

A 3×3 takes about 20 turns, a 5×5 about 105. If a colour was misread, press **Check colours** before the first turn. If the cube is not found, press **Use a square** and line it up by hand.

Works with standard colours: white opposite yellow, green opposite blue, red opposite orange. Even light helps. Camera pictures are processed in the browser and never uploaded.

## Run it locally

No build step and no dependencies.

```bash
python3 -m http.server 8391
```

Then open http://localhost:8391. Cameras only work on `localhost` or over HTTPS, which GitHub Pages provides.

## Tests

On a Mac, from this folder (swap in any file from `tests/` ending in `.test.js`):

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc tests/solver.test.js
```

`tests/browser-sim.js` replaces the camera with a simulated hand-held cube that follows only the words on the page.
