# Arm and foot pose of the still demo bodies for the phone apps

The phone apps load a still demo body and fit the atlas into it with one uniform scale, feet on the floor and box centres aligned. The still bodies are the rigged ANNY bodies with the hips of `DEMO_STANCE` (`stance.ts`) and the arm and foot turns below. The website does not use these turns.

With the hips alone, the arm vessels ended outside the hands. The turns were solved on 27 December 2026 to bring the arm's bones closest to the arm vessels in the apps' fit, on the files pinned in `DEMO_STANCE_MEASURED_ON` and, for the female, BodyParts3D's vessels fitted to HRA female.

Degrees from the rest pose, for the left arm, about the body's axes: x to the subject's left, y up, z forward, as three.js Euler angles in the order YZX. The right arm mirrors them (y and z change sign). A turn carries everything below its joint.

| Joint (rig bone)      | Female on HRA female (x / y / z) | Male on BodyParts3D (x / y / z) |
| --------------------- | -------------------------------- | ------------------------------- |
| Hips (`DEMO_STANCE`)  | 1.6 inward                       | 9.1 inward                      |
| Shoulder (upperarm01) | 8 / 1.5 / 0.75                   | −0.5 / −11.5 / −0.5             |
| Elbow (lowerarm01)    | 5 / −24 / 14.5                   | 3 / 30 / −4                     |
| Forearm (lowerarm02)  | 0 / −28.5 / 0                    | 0 / 40 / 0                      |
| Wrist (wrist)         | 5.5 / 0 / 18.75                  | −9 / 0 / −11.75                 |

The male's elbow and forearm twists sit at the limits set for the solve (30° and 40°).

The male's hands then turn a little further, on top of the table and about the same axes: 8° forearm twist (y), then 3.5 / 13 / −13° at the wrist. That is half of the turn that brings the most hand vessels inside the skin. The full turn left 25.9 % of the hand points outside instead of 31.6 %, but bent the hand sideways at the wrist; without the turn it was 50.6 % (all three before the foot turn).

The male's feet turn out by 20° at the ankle, about the vertical, so the soles stay flat. The atlas's feet turn out by about 23° and the body's pointed straight ahead. The foot vessel points outside the skin fell from 38.3 to 8.9 %. The female's feet stay straight: the same turn raised hers from 31.6 to 38.4 %, because her ankles stand on her bones, outside her narrower vessels.

## Rebuild the files

`bun run anatomy:export-still-bodies [folder]`, after `bun run anatomy:fetch`, writes both bodies to `data/anatomy/still` (gitignored) or the folder given, and fails when a file's SHA-256 is not the one pinned in `scripts/anatomy/export-still-bodies.ts`. The angles above are in that script. The triangles and the shading are copied from the still bodies `anatomy:fetch` installs, so only the positions, the placement and the credit are new. The pins were made on macOS arm64.

| File                                | Bytes   | SHA-256                                                            |
| ----------------------------------- | ------- | ------------------------------------------------------------------ |
| anny-adult-f.stance-hra-f.glb       | 110,104 | `dbfd94e84910dfe987323f36edd0fedfe204daa37a7716830dd0d57105c829ce` |
| anny-adult-m.stance-bodyparts3d.glb | 109,092 | `a5d7d38c99f7ff87edde21728a87de612c9ba443084207d7315af02719694d57` |

The search that found the arm angles was a one-off script and is not in this repository.

## Measurements and limits

`bun run anatomy:measure-still-bodies` prints these numbers again, in the apps' fit. "Before" is the earlier still body, posed for BodyParts3D.

| Measure                               | Female before | Hips only | Exported | Male before | Hips only | Exported |
| ------------------------------------- | ------------- | --------- | -------- | ----------- | --------- | -------- |
| Ankles apart, skin                    | 12.7 cm       | 30.3 cm   | 30.3 cm  | 21.2 cm     | 14.9 cm   | 15.8 cm  |
| Ankles apart, atlas bones             | 30.4 cm       | 30.4 cm   | 30.4 cm  | 16.9 cm     | 16.9 cm   | 16.9 cm  |
| Ankles apart, atlas vessels           | 24.5 cm       | 24.6 cm   | 24.6 cm  | 14.7 cm     | 14.7 cm   | 14.7 cm  |
| Feet turned out, skin                 | 1.5°          | 0.8°      | 0.8°     | 1.4°        | 1.2°      | 19.9°    |
| Feet turned out, atlas vessels        | 22.5°         | 22.5°     | 22.5°    | 22.8°       | 22.8°     | 22.8°    |
| Toes from the midline, skin           | 7.7 cm        | 16.2 cm   | 16.2 cm  | 11.8 cm     | 8.6 cm    | 14.8 cm  |
| Toes from the midline, atlas vessels  | 18.8 cm       | 18.8 cm   | 18.8 cm  | 14.1 cm     | 14.1 cm   | 14.1 cm  |
| Vessel points outside the skin, hands | 85.2 %        | 100.0 %   | 47.8 %   | 63.7 %      | 78.4 %    | 30.2 %   |
| Vessel points outside the skin, arms  | 38.9 %        | 77.8 %    | 18.1 %   | 33.0 %      | 10.6 %    | 11.0 %   |
| Vessel points outside the skin, legs  | 85.6 %        | 25.3 %    | 23.8 %   | 38.2 %      | 20.5 %    | 18.9 %   |
| Vessel points outside the skin, feet  | 96.4 %        | 32.8 %    | 31.6 %   | 29.3 %      | 38.4 %    | 8.9 %    |

- About half (female) and a third (male) of the hand vessel points still lie outside the skin: the body's hands and the atlas's differ in place, turn and finger shape, and the apps scale and move the atlas but never bend it.
- The female's hands stay as solved. Turning her wrists and fingers as well left 27 % outside at best, with fingers bent by up to 44°.
- The female's fitted vessels stand narrower at the ankles than her bones (24.6 against 30.4 cm). That comes from the vessels' fit to HRA female, not from this pose; the pose follows the bones.
- The female's feet point straight ahead (1° outward) where the atlas's turn out by about 23°; 31.6 % of her foot vessel points lie outside the skin. With only his hips turned, the male had the same trouble: 38.4 % against 29.3 % in the earlier body (44 against 24 % in a second count with its own bounds, taken before the foot turn).
- The male body is posed for BodyParts3D. On HRA male the hips need 0.3° instead of 9.1°.
