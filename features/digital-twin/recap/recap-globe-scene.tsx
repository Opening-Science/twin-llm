"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import {
  CatmullRomCurve3,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from "three";

import { FLIGHT_SECONDS, flightPose } from "./recap-motion";
import { useGlb } from "./recap-glb";

/**
 * "Where you moved" (#1018): Blender's globe, first whole, then a dive to
 * the walk's start and a flight along it at street height while the trail
 * draws itself in the brand's cream. The route is synthetic. Our own trail
 * is drawn from the delivered centre line so it can grow; Blender's Trail
 * mesh stays hidden, its pins stay.
 */

/** The trail's radius on the delivered globe (v2). */
const TRAIL_RADIUS = 0.517;
const TRAIL_CREAM = "#f8f8f4";
const SEGMENTS = 480;
const RADIAL = 8;

type Points = Readonly<{ gltf_xyz: readonly (readonly [number, number, number])[] }>;

type Parts = Readonly<{
  root: Group;
  tube: TubeGeometry;
  head: Mesh;
  pinStart: Object3D | null;
  pinEnd: Object3D | null;
  curve: CatmullRomCurve3;
}>;

/** Builds the flight's objects once, outside render, and returns what frames move. */
const buildParts = (globe: Object3D, line: readonly Vector3[]) => {
  const curve = new CatmullRomCurve3(line.map((p) => p.clone()));
  const tube = new TubeGeometry(curve, SEGMENTS, 0.0022, RADIAL, false);
  // The brand's cream-light (#f8f8f4), as Blender's brand objects carry it: a flat line, no glow.
  const material = new MeshStandardMaterial({
    color: TRAIL_CREAM,
    emissive: TRAIL_CREAM,
    emissiveIntensity: 0.6,
    roughness: 0.6,
  });
  // The walk's head: a small cream dot that travels with the drawing line.
  const dot = new SphereGeometry(0.004, 16, 12);
  const head = new Mesh(dot, material);
  // Satin, as the brand objects are meant to read: no metal, so no reflection map is needed.
  globe.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.forEach((one: unknown) => {
      if (one instanceof MeshStandardMaterial) {
        Object.assign(one, { metalness: 0, roughness: Math.max(one.roughness, 0.55) });
      }
    });
  });
  const trail = globe.getObjectByName("Trail");
  if (trail) trail.visible = false;
  const pinEnd = globe.getObjectByName("PinEnd") ?? null;
  if (pinEnd) pinEnd.visible = false;
  const root = new Group();
  root.add(globe, new Mesh(tube, material), head);
  const parts: Parts = {
    root,
    tube,
    head,
    pinStart: globe.getObjectByName("PinStart") ?? null,
    pinEnd,
    curve,
  };
  const dispose = () => {
    root.remove(globe);
    tube.dispose();
    material.dispose();
    dot.dispose();
  };
  return { parts, dispose };
};

const Flight = ({
  globe,
  line,
  onDone,
}: Readonly<{ globe: Object3D; line: readonly Vector3[]; onDone: () => void }>) => {
  const get = useThree((state) => state.get);
  const parts = useRef<Parts | null>(null);
  const started = useRef<number | null>(null);
  const done = useRef(false);

  useEffect(() => {
    const built = buildParts(globe, line);
    const { scene } = get();
    scene.add(built.parts.root);
    parts.current = built.parts;
    return () => {
      scene.remove(built.parts.root);
      parts.current = null;
      built.dispose();
    };
  }, [globe, line, get]);

  useFrame(({ clock, camera }) => {
    const p = parts.current;
    if (!p) return;
    const now = clock.getElapsedTime();
    started.current ??= now;
    const seconds = now - started.current;
    const { zoom, drawn, rise } = flightPose(seconds);
    p.tube.setDrawRange(0, Math.floor(drawn * SEGMENTS) * RADIAL * 6);

    const at = p.curve.getPointAt(Math.min(drawn, 0.999));
    const ahead = p.curve.getPointAt(Math.min(drawn + 0.06, 1));
    const up = at.clone().normalize();
    const back = at.clone().sub(ahead).normalize();
    // Street height: above the head and behind it, looking ahead along the walk.
    const near = at.clone().addScaledVector(up, 0.16).addScaledVector(back, 0.2);
    const far = p.curve.getPointAt(0).clone().normalize().multiplyScalar(3.1);
    // The end: high over the walk's middle, the whole walk in view.
    const middle = p.curve.getPointAt(0.5);
    const overview = middle
      .clone()
      .normalize()
      .multiplyScalar(TRAIL_RADIUS + 0.55);
    const street = new Vector3().lerpVectors(far, near, zoom);
    camera.position.lerpVectors(street, overview, rise);
    const look = new Vector3().lerpVectors(new Vector3(), ahead, zoom).lerp(middle, rise);
    camera.up.copy(new Vector3(0, 1, 0).lerp(up, zoom * (1 - rise)).normalize());
    camera.lookAt(look);
    (camera as PerspectiveCamera).updateProjectionMatrix();

    p.head.position.copy(at);
    p.head.visible = drawn > 0.001 && drawn < 0.999;
    p.head.scale.setScalar(1 + 2 * (1 - zoom));
    if (p.pinStart) p.pinStart.visible = zoom < 0.4 || rise > 0.2;
    if (p.pinEnd) p.pinEnd.visible = drawn >= 0.999;
    if (!done.current && seconds >= FLIGHT_SECONDS) {
      done.current = true;
      onDone();
    }
  });

  return null;
};

export const RecapGlobeScene = ({
  src,
  onFail,
  onReady,
  onDone,
}: Readonly<{
  src: string;
  onFail: () => void;
  onReady: () => void;
  onDone: () => void;
}>) => {
  const globe = useGlb(src, onFail);
  const [line, setLine] = useState<readonly Vector3[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    // A path on this app: the delivered centre line, synthetic.
    void fetch("/recap/objects/globe_trail_points_v2.json")
      .then((response) => (response.ok ? (response.json() as Promise<Points>) : null))
      .then((points) => {
        if (cancelled) return;
        if (!points?.gltf_xyz?.length) return onFail();
        setLine(
          points.gltf_xyz.map(([x, y, z]) =>
            new Vector3(x, y, z).multiplyScalar(TRAIL_RADIUS * 1.003),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) onFail();
      });
    return () => {
      cancelled = true;
    };
  }, [onFail]);
  if (globe === null || line === null) return null;
  return (
    <Canvas
      className="recap-globe-scene"
      camera={{ position: [0, 0, 3.1], fov: 36, near: 0.005, far: 20 }}
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      onCreated={({ gl }) => {
        gl.setClearAlpha(0);
        onReady();
      }}
    >
      {/* Satin brand objects: plain light, no reflection map to wash them out. */}
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 2, 4]} intensity={1.6} />
      <Flight globe={globe} line={line} onDone={onDone} />
    </Canvas>
  );
};
