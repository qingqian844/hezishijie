# Loading artwork provenance

Visual reference: the user's `Screen Recording 2026-10-05 at 22.11.08.mov` (10.68 seconds). The user explicitly requested background, logo and interaction together. The maintenance notice is not reproduced in normal successful loading.

The plaza entry theme uses:

- `reference-frame.png`: an unmodified extracted video frame (2258×1656). CSS shows only the game canvas rectangle (169,324)–(2089,1476), normalized to the existing 1024×630 canvas. It preserves the visible canyon, sun, sky, clouds and side landscape.
- `background-v3.png`: Image Gen restoration from the normalized reference. It repairs the central notice/bar/count/hammer/mouse overlays while preserving the HeziReborn composition. The visible logo lettering behind the notice cannot be recovered exactly from the recording.
- `reference-mask.svg`: a rendering mask with soft windows over recorded UI. This blends the repaired center with the original visible landscape; it is not replacement logo/illustration art.
- `mouse-v2.png`: transparent Image Gen reconstruction, short rounded brown body, large white eye, cream rump, red nose, short curved tail. Display size is 65×28 with its transparent margins accounted for.
- `hammer.png`: transparent Image Gen reconstruction of the gray mallet and orange handle, displayed at 55×74. The hammer head anchors to the real pointer and mirrors with horizontal movement.

Previous `background.png`, `background-v2.png` and `mouse.png` are retained revisions; the live loader uses the files above.

Restoration prompt: remove only the maintenance toast, progress bar/count, hammer and mouse; reconstruct those occluded regions; keep the existing canyon, sun, clouds, rocks, river, cacti, HeziReborn lettering and yellow helmet worker in their reference locations/proportions/colors. Keep the irregular hand-drawn letters, thick black border, white outline and orange lower edge; no re-typesetting or new scene.

Mouse prompt: reference-led short plump brown mouse, large white eye/red nose, cream rump, curved narrow tail with a round tip, white outer keyline, no legs, transparent background. It was iterated once after visual inspection. Ear and outline details remain slightly different from the recording.

Hammer prompt: reference-led gray rubber mallet with dark outlines, orange-brown handle and upper-right circular gray striking face, transparent background.

Motion observed in the recording: short eased mouse darts separated by pauses, about 300ms of hit recoil, then fast escape; orange/yellow pointed impact and white bubbles to the lower-right; direction-dependent hammer poses and a downward strike. The worker and logo are static. The implementation uses real loaded-resource counts (19 login /14 station /83 game), with a 2.6s minimum and completion fade. Authenticated resources retain the existing same-origin cookie; redirected login HTML does not count as a successful game preload.

New directory check (2026-10-06): all 152 images in `Downloads/盒子世界` are flattened historical screenshots/reference art; no exact loading background, logo, worker, hammer, mouse, login or station asset was found. These are reference-led reconstructions, not recovered original source assets. Exact pixel equivalence is not claimed.

## Music week and scene changes

`music-week-kunta-v1.webp` is a reconstruction of the movie artwork visible at 00:30 in episode 1 and 02:42 in episode 3. The actual station, room and resource counts are computed by the client. Music week reuses the mouse and hammer, not the HeziReborn window mask. See the [art notes and prompt](../../../../docs/video-restoration.md#昆塔载入画面).
