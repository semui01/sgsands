# Marina Bay Sands - procedural three.js scene + promo video (working notes)

Everything lives in /home/user/mbs. All geometry/textures/shaders are generated in code (no external assets).

## Build / test
- `node build.mjs src/main.js dist/marina_bay_sands.html`  -> single self-contained HTML (three inlined). `--dev` = unminified.
- Stills: `node tools/shot.mjs dist/test_world.html /tmp/shots/x '[{name,el,pos,look,fov,...}]' W H quality` (headless Chromium + SwiftShader; ~1-7 s/frame @960x540).
- World frame: +X east, +Z south, bay to the NORTH (-Z). MBS axis along X, cantilever at -X end. Sun azimuth default -64deg (WNW). y=0 water, 3.2 quay.
- Sun elevation drives everything (mood keyframes in atmos.js, display-referred sky colours / exposure; lights are exposure-compensated via U.uExpInv).

## Modules (src/)
util, atmos (sky/clouds/fog/env/mood), water (bay + planar reflection), post (HDR bloom/ACES/grade), app (renderer, quality, shots),
facade (procedural curtain wall shader), textures, geo (builders), trees (foliage+people), lights (night registry),
mbs (towers, skypark, pool), podium (podium, crystal pavilions), ground (land, roads, lamps), landmarks (museum, helix), gardens (supertrees, domes), city (skyline, flyer, esplanade), world (assembly).

## Gotchas found
- THREE.Color ignores array args -> use new Color(r,g,b).
- util.merge must keep custom attributes (aBld/aTint) or facade cells become 0 -> NaN -> black bloom.
- Material.clone() drops onBeforeCompile patches.

## Deliverables (in /home/user/mbs)
- `marina_bay_sands.html`   single self-contained interactive scene (three.js inlined, ~750 KB, no external assets)
- `marina_bay_sands_promo.mp4`  44 s, 1920x1080, 24 fps, H.264 + AAC (-16.3 LUFS, peak -2.3 dBFS)
- `marina_bay_sands_poster.jpg`  poster frame from the film
- `video/` score (numpy synth), cue export, assemble script, notes.  `tools/` stills + frame renderer.

## Rebuild
- `npm install`  then  `npm run build:all`  (writes marina_bay_sands.html and the hosted index.html)
- Frames: `node tools/render_video.mjs --out /tmp/frames --w 1920 --h 1080 --workers 3 --page dist/final.html`
- Encode + score: `CRF=20 video/assemble.sh /tmp/frames marina_bay_sands_promo.mp4`
- Viewer URL options: `?q=low|medium|high`; keys 1-6 views, Space = cinematic, [ ] time of day, P photo, H hide UI, F fullscreen.
