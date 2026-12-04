'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { MathUtils, NoToneMapping, type Group, type Mesh } from 'three';

const RING_RADIUS = 1.42;
const RING_ARC = Math.PI * 1.72;
const GAP_ROTATION = 1.18;

function ContextGuard({ onReady, onFallback }: { onReady: () => void; onFallback: () => void }) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    onReady();
    const canvas = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
      onFallback();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, [gl, onFallback, onReady]);

  return null;
}

function Signal({ color }: { color: string }) {
  const ref = useRef<Mesh>(null);
  const gapCenter = useMemo(() => (RING_ARC + Math.PI * 2) / 2, []);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) {
      return;
    }
    const angle = gapCenter + Math.sin(state.clock.elapsedTime * 0.7) * 0.16;
    mesh.position.set(Math.cos(angle) * RING_RADIUS, Math.sin(angle) * RING_RADIUS, 0);
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.145, 32, 32]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

function MarkMesh({ ink, accent }: { ink: string; accent: string }) {
  return (
    <>
      <group scale={0.78}>
        <group rotation={[0, 0, GAP_ROTATION]}>
          <mesh>
            <torusGeometry args={[RING_RADIUS, 0.075, 28, 180, RING_ARC]} />
            <meshBasicMaterial color={ink} />
          </mesh>
          <mesh>
            <torusGeometry args={[1.68, 0.01, 12, 96]} />
            <meshBasicMaterial color={ink} transparent opacity={0.22} />
          </mesh>
          <Signal color={accent} />
        </group>
        <group rotation={[0, 0, -0.52]}>
          {[-0.28, 0, 0.28].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <boxGeometry args={[1.05, 0.085, 0.12]} />
              <meshBasicMaterial color={ink} />
            </mesh>
          ))}
        </group>
      </group>
    </>
  );
}

function Rig({
  children,
  scroll,
}: {
  children: ReactNode;
  scroll: { current: number };
}) {
  const ref = useRef<Group>(null);

  useFrame((state, delta) => {
    const group = ref.current;
    if (!group) {
      return;
    }
    const targetX = 0.16 - state.pointer.y * 0.2;
    const targetY = -0.22 + state.pointer.x * 0.32 + scroll.current * 0.45;
    group.rotation.x = MathUtils.damp(group.rotation.x, targetX, 4, delta);
    group.rotation.y = MathUtils.damp(group.rotation.y, targetY, 4, delta);
  });

  return <group ref={ref}>{children}</group>;
}

export function HeroScene({
  ink,
  accent,
  scroll,
  playing,
  onReady,
  onFallback,
}: {
  ink: string;
  accent: string;
  scroll: { current: number };
  playing: boolean;
  onReady: () => void;
  onFallback: () => void;
}) {
  return (
    <Canvas
      camera={{ position: [0, 0.02, 6.1], fov: 28 }}
      dpr={[1, 1.5]}
      frameloop={playing ? 'always' : 'never'}
      gl={{ alpha: true, antialias: true, powerPreference: 'default' }}
      style={{ width: '100%', height: '100%', touchAction: 'pan-y' }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = NoToneMapping;
      }}
    >
      <ContextGuard onReady={onReady} onFallback={onFallback} />
      <Rig scroll={scroll}>
        <Float speed={1.15} rotationIntensity={0.08} floatIntensity={0.18} floatingRange={[-0.04, 0.05]}>
          <MarkMesh ink={ink} accent={accent} />
        </Float>
      </Rig>
    </Canvas>
  );
}
