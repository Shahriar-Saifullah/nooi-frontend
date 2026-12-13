"use client";

/**
 * ModelViewer — the 3D tab on a product detail page
 * ----------------------------------------------------------------------------
 * Renders the catalog GLB that a product maps to, so "3D ready" means something
 * a shopper can actually look at.
 *
 * Deliberately isolated from ThreeSceneV2. That component carries the whole
 * room — walls, openings, snapping, walk controls — and none of it applies to a
 * single object on a turntable. Sharing it would couple the shop to the canvas
 * renderer for no benefit.
 *
 * Import this with next/dynamic and { ssr: false }. Three.js touches `window`
 * on module load, and the GLB is several megabytes that should only be fetched
 * when the shopper opens the tab.
 */

import React, { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, useGLTF, Stage, Html } from "@react-three/drei";
import * as THREE from "three";

interface Props {
  /** Public path from CatalogItem.path, e.g. "/models/sofa_3seat.glb" */
  modelPath: string;
  /** Real-world size in cm, used to normalise wildly different model scales. */
  size?: { w: number; d: number; h: number };
  /** Turntable while the shopper hasn't touched it yet. */
  autoRotate?: boolean;
}

function Model({ modelPath, size, onRadius }: { modelPath: string; size?: Props["size"]; onRadius: (r: number) => void }) {
  const { scene } = useGLTF(modelPath);
  const ref = useRef<THREE.Group>(null);

  // Catalog GLBs are authored at wildly different scales — some in metres,
  // some in centimetres, some arbitrary. The canvas normalises by measuring the
  // bounding box and scaling to the catalog `size`; do the same here so a lamp
  // and a sectional both frame sensibly.
  const { object, radius } = React.useMemo(() => {
    const copy = scene.clone(true);

    const box = new THREE.Box3().setFromObject(copy);
    const dims = new THREE.Vector3();
    box.getSize(dims);
    const current = Math.max(dims.x, dims.y, dims.z);

    if (size) {
      const target = Math.max(size.w, size.d, size.h) / 100; // cm → m
      if (current > 0) copy.scale.setScalar(target / current);
    } else if (current > 0 && (current > 3 || current < 0.3)) {
      // Normalise unscaled custom GLBs to ~1m so camera frames them nicely
      copy.scale.setScalar(1.0 / current);
    }

    // Recentre on the origin so orbiting doesn't swing around empty space.
    const centred = new THREE.Box3().setFromObject(copy);
    const centre = new THREE.Vector3();
    centred.getCenter(centre);
    copy.position.sub(centre);
    // the turntable spins about Y, so frame the bounding sphere
    const sphere = centred.getBoundingSphere(new THREE.Sphere());
    return { object: copy, radius: sphere.radius || 1 };
  }, [scene, size]);

  useEffect(() => { onRadius(radius); }, [radius, onRadius]);

  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.15;
  });

  return <group ref={ref}><primitive object={object} /></group>;
}

/**
 * Fit the whole model in view with ~10% margin, on load and whenever the
 * viewer is resized (client brief bug #5: big pieces were cut off at the edge).
 */
function FitCamera({ radius }: { radius: number }) {
  const { camera, size } = useThree();
  const controls = useThree(s => s.controls) as unknown as { target: THREE.Vector3; minDistance: number; maxDistance: number; update: () => void } | null;
  /* eslint-disable react-hooks/immutability -- three.js camera and controls are mutable objects by design */
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const vFov = THREE.MathUtils.degToRad(cam.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (size.width / Math.max(1, size.height)));
    const fit = Math.min(vFov, hFov);
    const dist = (radius / Math.sin(fit / 2)) * 1.1;
    const dir = new THREE.Vector3(1, 0.65, 1).normalize();
    cam.position.copy(dir.multiplyScalar(dist));
    cam.near = Math.max(0.01, dist / 100);
    cam.far = dist * 20;
    cam.updateProjectionMatrix();
    cam.lookAt(0, 0, 0);
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.minDistance = radius * 1.05;
      controls.maxDistance = dist * 3;
      controls.update();
    }
  }, [camera, size.width, size.height, radius, controls]);
  /* eslint-enable react-hooks/immutability */
  return null;
}

function Fallback() {
  return (
    <Html center>
      <span className="text-[11.5px] text-[#8E9493]">Loading model…</span>
    </Html>
  );
}

export default function ModelViewer({ modelPath, size }: Props) {
  const [radius, setRadius] = useState(1);
  return (
    <Canvas
      camera={{ position: [1.8, 1.2, 1.8], fov: 40 }}
      dpr={[1, 2]}
      gl={{ antialias: true, preserveDrawingBuffer: false }}
      style={{ background: "#F1F4F4" }}
    >
      <Suspense fallback={<Fallback />}>
        <Stage intensity={0.4} environment="city" adjustCamera={false} shadows="contact">
          <Model modelPath={modelPath} size={size} onRadius={setRadius} />
        </Stage>
      </Suspense>
      <FitCamera radius={radius} />
      <OrbitControls
        makeDefault
        enablePan={false}
        // Stop below the floor — an upside-down sofa is not a feature.
        maxPolarAngle={Math.PI / 2.05}
      />
    </Canvas>
  );
}
