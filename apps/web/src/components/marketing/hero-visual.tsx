'use client';

import { useMotionValueEvent, useScroll } from 'framer-motion';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HeroFallback } from './hero-fallback';

const HeroScene = dynamic(
  () => import('./hero-scene').then((mod) => mod.HeroScene),
  { ssr: false, loading: () => null },
);

type Mode = 'static' | 'webgl';

function prefersStaticScene(): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) {
    return true;
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 2) {
    return true;
  }
  if (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) {
    return true;
  }
  return false;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function readColors(): { ink: string; accent: string } {
  const dark = document.documentElement.classList.contains('dark');
  return dark
    ? { ink: '#FFFFFF', accent: '#9B84FF' }
    : { ink: '#0A0A0B', accent: '#6C47FF' };
}

export function HeroVisual() {
  const [mode, setMode] = useState<Mode>('static');
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [colors, setColors] = useState({ ink: '#0A0A0B', accent: '#6C47FF' });
  const scroll = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll();

  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    scroll.current = value;
  });

  const onReady = useCallback(() => setReady(true), []);
  const onFallback = useCallback(() => {
    setReady(false);
    setMode('static');
  }, []);

  useEffect(() => {
    if (prefersStaticScene() || !hasWebGL()) {
      setMode('static');
      return;
    }
    setColors(readColors());
    setMode('webgl');
    const root = document.documentElement;
    const observer = new MutationObserver(() => setColors(readColors()));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || mode !== 'webgl') {
      return;
    }
    const sync = () => {
      const hidden = document.visibilityState === 'hidden';
      setPlaying(!hidden);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = entry?.isIntersecting ?? false;
        setPlaying(visible && document.visibilityState !== 'hidden');
      },
      { threshold: 0.08 },
    );
    io.observe(node);
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'webgl' || ready) {
      return;
    }
    const timer = window.setTimeout(() => setMode('static'), 5000);
    return () => window.clearTimeout(timer);
  }, [mode, ready]);

  const showScene = mode === 'webgl';

  return (
    <div
      ref={rootRef}
      className="relative h-[300px] w-full sm:h-[420px] lg:h-[520px]"
      role="img"
      aria-label="Observation ring: an open circle, three liquidity layers, and a violet signal in the gap."
    >
      <div className={ready ? 'invisible' : 'h-full'} aria-hidden="true">
        <HeroFallback />
      </div>
      {showScene ? (
        <div className={`absolute inset-0 ${ready ? '' : 'invisible'}`} aria-hidden="true">
          <HeroScene
            ink={colors.ink}
            accent={colors.accent}
            scroll={scroll}
            playing={playing}
            onReady={onReady}
            onFallback={onFallback}
          />
        </div>
      ) : null}
    </div>
  );
}
