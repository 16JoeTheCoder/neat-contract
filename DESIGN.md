# DESIGN
Look: flat 2D side view, detailed industrial mechs, storm harbour at night. Original designs only.
Targets: art/reference-ingame.jpg (game), art/reference-hud.jpg and art/reference-hangar.jpg (UI layout and mood, not in-game art).
## Palette
ink #060C10, panel rgba(6,12,16,.85), line #2C4752, text #E6EEF2, muted #9AB0BA
team A #FF9C3A, team B #46D6FF, heat #FF5A3C, ok #7BE0A0, hazard #C99A1C
## Type
Saira Condensed 500/700/800 for UI; IBM Plex Mono 500 for numbers. Bundle via @fontsource.
## Shape
Chamfered panels (12 px), 1 px lines, buttons 44 px high, labels max 2 words.
## Mechs
Slim, long-legged, visible joints and gaps. Bevelled plates, team colour on armour caps, one weapon arm.
Readable silhouette first; no hoses or greebles that hide limb motion.
## Arena
Sky gradient, two skyline parallax layers, flat floor with hazard stripes, thin rain at 1x only.
## Camera
Default follows the focus duel. Wheel zooms to cursor, drag pans, F re-follows.
## Motion
Procedural legs (two-bone IK). Recoil kick, thruster flame, additive flashes and sparks, debris on shear.
No screen shake at 5x/10x.
## Section map
Combat: top bar, two unit cards, bottom strip. Hangar: module list, turntable preview, stats and deploy.
