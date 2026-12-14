"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { createMotoGpBikeRig } from "@/lib/motogp-bike-model";
import type { LiveryConfig } from "@/types/f1";

export interface Bike360PreviewProps {
  modelUrl?: string | null;
  livery?: LiveryConfig | null;
  className?: string;
  heightClass?: string;
}

/**
 * Interactive 360-degree 3D studio preview of the selected MotoGP bike + 3D rider.
 * Automatically orbits smoothly and supports pointer drag for 360-degree inspection.
 */
export const Bike360Preview: React.FC<Bike360PreviewProps> = ({
  modelUrl,
  livery,
  className = "",
  heightClass = "h-52",
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ReturnType<typeof createMotoGpBikeRig> | null>(null);
  const yawRef = useRef(0.65);
  const pitchRef = useRef(0.22);
  const draggingRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !modelUrl) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1018);

    const w = Math.max(240, el.clientWidth || 380);
    const h = Math.max(180, el.clientHeight || 220);
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    // Studio key, rim & floor turntable
    const hemi = new THREE.HemisphereLight(0xdce7ff, 0x1a202c, 1.35);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3.5, 5.2, 4.0);
    const rim = new THREE.DirectionalLight(0x88ccff, 1.1);
    rim.position.set(-4.0, 2.5, -3.5);
    scene.add(hemi, key, rim);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.54, 0.04, 48),
      new THREE.MeshStandardMaterial({ color: 0x151a24, roughness: 0.32, metalness: 0.5 })
    );
    disc.position.y = -0.02;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.46, 48),
      new THREE.MeshBasicMaterial({ color: 0xccff00, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(disc, ring);

    const rig = createMotoGpBikeRig({
      url: modelUrl,
      initialLivery: livery ?? undefined,
      opponent: true,
    });
    scene.add(rig.root);
    rigRef.current = rig;

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const cw = Math.max(120, el.clientWidth);
      const ch = Math.max(120, el.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
    });
    ro.observe(el);

    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) * 0.001));
      prev = now;
      if (!draggingRef.current.active) {
        yawRef.current += dt * 0.65;
      }
      const dist = 3.15;
      const y = 0.72 + Math.sin(pitchRef.current) * 1.45;
      const horiz = dist * Math.cos(pitchRef.current * 0.5);
      camera.position.set(Math.sin(yawRef.current) * horiz, y, Math.cos(yawRef.current) * horiz);
      camera.lookAt(0, 0.74, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      rigRef.current = null;
      rig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
  }, [modelUrl]);

  useEffect(() => {
    if (rigRef.current && livery) {
      rigRef.current.setLivery(livery);
    }
  }, [livery]);

  return (
    <div
      className={`relative select-none overflow-hidden rounded-lc-tile bg-lc-well cursor-grab active:cursor-grabbing ${heightClass} ${className}`}
      onPointerDown={(e) => {
        draggingRef.current = { active: true, x: e.clientX, y: e.clientY };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current.active) return;
        const dx = e.clientX - draggingRef.current.x;
        const dy = e.clientY - draggingRef.current.y;
        draggingRef.current.x = e.clientX;
        draggingRef.current.y = e.clientY;
        yawRef.current -= dx * 0.012;
        pitchRef.current = THREE.MathUtils.clamp(pitchRef.current + dy * 0.008, -0.1, 0.85);
      }}
      onPointerUp={(e) => {
        draggingRef.current.active = false;
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      }}
      onPointerCancel={() => {
        draggingRef.current.active = false;
      }}
    >
      <div ref={hostRef} className="size-full" />
      <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/65 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-lc-volt uppercase">
        360° Preview · Drag
      </span>
    </div>
  );
};
