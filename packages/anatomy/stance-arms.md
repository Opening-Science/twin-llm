# Arm pose of the still demo bodies for the phone apps

The phone apps load a still demo body and fit the atlas into it with one uniform scale, feet on the floor and box centres aligned. The still bodies are the rigged ANNY bodies with the hips of `DEMO_STANCE` (`stance.ts`) and the arm turns below. The website does not use these arm turns.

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

Measured in the apps' fit. "Before" is the earlier still body, posed for BodyParts3D.

| Measure                               | Female before | Hips only | Hips and arms | Male before | Hips only | Hips and arms |
| ------------------------------------- | ------------- | --------- | ------------- | ----------- | --------- | ------------- |
| Ankles apart, skin                    | 12.7 cm       | 30.3 cm   | 30.3 cm       | 21.2 cm     | 14.9 cm   | 14.9 cm       |
| Ankles apart, atlas bones             | 30.4 cm       | 30.4 cm   | 30.4 cm       | 16.9 cm     | 16.9 cm   | 16.9 cm       |
| Ankles apart, atlas vessels           | 24.5 cm       | 24.6 cm   | 24.6 cm       | 14.7 cm     | 14.7 cm   | 14.7 cm       |
| Vessel points outside the skin, hands | 85.2 %        | 100.0 %   | 47.8 %        | 63.7 %      | 78.4 %    | 50.6 %        |
| Vessel points outside the skin, arms  | 38.9 %        | 77.8 %    | 18.1 %        | 33.0 %      | 10.6 %    | 11.5 %        |
| Vessel points outside the skin, legs  | 85.6 %        | 25.3 %    | 23.8 %        | 38.2 %      | 20.5 %    | 20.3 %        |
| Vessel points outside the skin, feet  | 96.4 %        | 32.8 %    | 31.6 %        | 29.3 %      | 38.4 %    | 38.3 %        |

- About half of the hand vessel points still lie outside the skin: the apps scale and move the atlas but never bend it.
- The female's fitted vessels stand narrower at the ankles than her bones (24.6 against 30.4 cm). That comes from the vessels' fit to HRA female, not from this pose; the pose follows the bones.
- The male body is posed for BodyParts3D. On HRA male the hips need 0.3° instead of 9.1°.
