"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  Raycaster,
  SphereGeometry,
  Vector3,
} from "three";

import {
  CAMERA_FAR,
  CAMERA_NEAR,
  FLIGHT_SECONDS,
  flightPose,
  GLOBE_RADIUS,
  globePoint,
  LAND_RADIUS,
  type LatLon,
  pinSpot,
} from "./recap-motion";
import { useGlb } from "./recap-glb";

/**
 * "Where you moved" (#1018): Blender's land-and-sea globe, first whole, then
 * turning until the walk faces us and diving down to it. Where the walk was
 * comes from the data (`centre`), never from the globe file; a cream pin
 * marks it. The route itself is drawn flat once the flight lands.
 */

const PIN_CREAM = "#f8f8f4";
/** The pin sits just on top of the land (globe_v3.json). */
const PIN_RADIUS = LAND_RADIUS + 0.002;
/** The key light, kept up and to the right of the camera so the walk is always lit. */
const KEY_LIGHT = "key";

/** Names a delivered globe may still carry from older passes; none are ours to show. */
const BAKED = ["Trail", "PinStart", "PinEnd"] as const;

type Parts = Readonly<{ root: Group; pin: Mesh; target: Vector3; start: Vector3 }>;

/** The pin's size once down over the walk, in model units, and as degrees of arc with a margin. */
const PIN_END_SIZE = 0.0035;
const PIN_DISC_DEGREES = ((PIN_END_SIZE / GLOBE_RADIUS) * 180) / Math.PI + 0.05;

/**
 * Whether a lat/lon is land on this globe: a ray from outside straight
 * down to the sea's surface meets the Land mesh. Without a Land mesh,
 * everything counts as land and the pin stays where the walk was.
 */
const landTest = (globe: Object3D) => {
  const land = globe.getObjectByName("Land");
  globe.updateMatrixWorld(true);
  const ray = new Raycaster();
  ray.far = 1 - GLOBE_RADIUS + 0.001;
  return (point: LatLon): boolean => {
    if (!land) return true;
    const out = new Vector3(...globePoint(point.lat, point.lon, 1));
    ray.set(out, out.clone().negate());
    return ray.intersectObject(land, true).length > 0;
  };
};

/** Builds the flight's objects once, outside render, and returns what frames move. */
const buildParts = (globe: Object3D, lat: number, lon: number) => {
  BAKED.forEach((name) => {
    const baked = globe.getObjectByName(name);
    if (baked) baked.visible = false;
  });
  const material = new MeshStandardMaterial({
    color: PIN_CREAM,
    emissive: PIN_CREAM,
    emissiveIntensity: 0.6,
    roughness: 0.6,
  });
  const dot = new SphereGeometry(1, 20, 14);
  const pin = new Mesh(dot, material);
  // The coast is coarse, so the pin moves to the nearest spot that is land all round.
  const spot = pinSpot({ lat, lon }, PIN_DISC_DEGREES, landTest(globe));
  pin.position.set(...globePoint(spot.lat, spot.lon, PIN_RADIUS));
  const root = new Group();
  root.add(globe, pin);
  // Start a quarter turn west of the walk and a little south, so the turn reads.
  const start = new Vector3(...globePoint(Math.max(-60, lat - 30), lon - 80, 1));
  // The zoom ends over the pin, so it ends a little inland when the pin moved.
  const target = new Vector3(...globePoint(spot.lat, spot.lon, 1));
  const dispose = () => {
    root.remove(globe);
    dot.dispose();
    material.dispose();
  };
  return { parts: { root, pin, target, start } satisfies Parts, dispose };
};

const Flight = ({
  globe,
  centre,
  onDone,
  speed,
}: Readonly<{
  globe: Object3D;
  centre: Readonly<{ lat: number; lon: number }>;
  onDone: () => void;
  /** The story's playback speed: 1.5× flies faster, so the landing is never cut short. */
  speed: number;
}>) => {
  const get = useThree((state) => state.get);
  const parts = useRef<Parts | null>(null);
  // Flight time from frame deltas, so a paused frameloop holds it exactly.
  const seconds = useRef(0);
  const done = useRef(false);
  const { lat, lon } = centre;

  useEffect(() => {
    const built = buildParts(globe, lat, lon);
    const { scene } = get();
    scene.add(built.parts.root);
    parts.current = built.parts;
    return () => {
      scene.remove(built.parts.root);
      parts.current = null;
      built.dispose();
    };
  }, [globe, lat, lon, get]);

  useFrame(({ camera, scene }, delta) => {
    const p = parts.current;
    if (!p) return;
    seconds.current += Math.min(delta, 0.1) * speed;
    const { turn, zoom } = flightPose(seconds.current);
    // Along the great circle from the start to the walk, then straight down.
    const facing = p.start.clone().lerp(p.target, turn).normalize();
    const distance = CAMERA_FAR + (CAMERA_NEAR - CAMERA_FAR) * zoom;
    camera.position.copy(facing).multiplyScalar(distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    const right = new Vector3().crossVectors(camera.up, facing).normalize();
    scene
      .getObjectByName(KEY_LIGHT)
      ?.position.copy(facing)
      .multiplyScalar(2)
      .addScaledVector(right, 1.2)
      .addScaledVector(camera.up, 1);
    (camera as PerspectiveCamera).updateProjectionMatrix();
    // Big enough to find on the whole globe, small once down over the walk.
    p.pin.scale.setScalar(0.008 + (PIN_END_SIZE - 0.008) * zoom);
    if (!done.current && seconds.current >= FLIGHT_SECONDS) {
      done.current = true;
      onDone();
    }
  });

  return null;
};

export const RecapGlobeScene = ({
  src,
  centre,
  onFail,
  onReady,
  onDone,
  paused = false,
  speed = 1,
}: Readonly<{
  src: string;
  /** Where the walk was: the globe turns to it and dives down to it. */
  centre: Readonly<{ lat: number; lon: number }>;
  onFail: () => void;
  onReady: () => void;
  onDone: () => void;
  /** Stops the frameloop, and with it the flight, while the story is held. */
  paused?: boolean;
  speed?: number;
}>) => {
  const globe = useGlb(src, onFail);
  if (globe === null) return null;
  return (
    <Canvas
      className="recap-globe-scene"
      camera={{ position: [0, 0, CAMERA_FAR], fov: 36, near: 0.01, far: 20 }}
      dpr={[1, 2]}
      frameloop={paused ? "never" : "always"}
      gl={{ alpha: true, antialias: true }}
      onCreated={({ gl }) => {
        gl.setClearAlpha(0);
        onReady();
      }}
    >
      {/* Satin brand objects: plain light, no reflection map to wash them out. */}
      <ambientLight intensity={0.9} />
      <directionalLight name={KEY_LIGHT} position={[3, 2, 4]} intensity={1.6} />
      <Flight globe={globe} centre={centre} onDone={onDone} speed={speed} />
    </Canvas>
  );
};
