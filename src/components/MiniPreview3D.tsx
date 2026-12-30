import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Loader2, RotateCcw } from 'lucide-react';
import { animateHumanRig, createHumanRig } from '../game/characters';
import { TIME_OF_DAY_PRESETS, TimeOfDayPreset } from '../game/gameConfig';
import { loadModelBundle } from '../game/modStorage';
import { applySettledGltfTransform, disposeObject3D, SettledGltfInfo } from '../game/gltfNormalize';
import {
  createRetargetedAnimationController,
  loadAnimationSettings,
  RetargetedAnimationBundle,
  setRetargetedAction,
  SkeletonRetargetProfile,
} from '../game/animationRetarget';
import { parseModelBundle } from '../game/modelPipeline';
import { buildSceneObjectMesh, SceneObjectRecord } from '../game/sceneObjects';
import { createProceduralTextures } from '../game/textures';
import {
  ActionState,
  AnimationSettings,
  CharacterGender,
  CustomModelRecord,
  DressCodeId,
} from '../game/types';

export type PreviewSubject = 'hero' | 'tree' | 'house' | 'vehicle' | 'custom_code' | 'scene_object';

interface MiniPreview3DProps {
  subject: PreviewSubject;
  gender?: CharacterGender;
  dressCode?: DressCodeId;
  customModel?: CustomModelRecord | null;
  timeOfDay?: TimeOfDayPreset;
  customCode?: string;
  sceneObject?: SceneObjectRecord | null;
  heightClass?: string;
  previewAction?: ActionState;
  animSettings?: AnimationSettings;
  onRetargetInfo?: (info: {
    profile: SkeletonRetargetProfile;
    sourceByAction: Partial<Record<ActionState, 'embedded' | 'shared_pack' | 'retargeted'>>;
  } | null) => void;
}

export const MiniPreview3D: React.FC<MiniPreview3DProps> = ({
  subject,
  gender = 'man',
  dressCode = 'tactical',
  customModel = null,
  timeOfDay = 'twilight',
  customCode = '',
  sceneObject = null,
  heightClass = 'h-64',
  previewAction = 'idle',
  animSettings,
  onRetargetInfo,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [yaw, setYaw] = useState(0.55);
  const [pitch, setPitch] = useState(0.24);
  const [dist, setDist] = useState(5.2);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [adviceText, setAdviceText] = useState<string | null>(null);
  const [isLoadingModel, setIsLoadingModel] = useState(false);

  const previewActionRef = useRef<ActionState>(previewAction);
  const actionTimeRef = useRef(0);
  if (previewActionRef.current !== previewAction) {
    previewActionRef.current = previewAction;
    actionTimeRef.current = 0;
  }
  const animSettingsRef = useRef<AnimationSettings>(animSettings ?? loadAnimationSettings());
  animSettingsRef.current = animSettings ?? loadAnimationSettings();
  const retargetRef = useRef<RetargetedAnimationBundle | null>(null);
  const onRetargetInfoRef = useRef(onRetargetInfo);
  onRetargetInfoRef.current = onRetargetInfo;

  const viewRef = useRef({ yaw, pitch, dist });
  viewRef.current = { yaw, pitch, dist };

  // Keep loaded custom model references so slider drags transform instantaneously
  // without destroying the WebGL context or re-parsing the binary!
  const customRootRef = useRef<THREE.Object3D | null>(null);
  const customSettledRef = useRef<SettledGltfInfo | null>(null);
  const customTransformRef = useRef({
    scale: customModel?.scale ?? 1,
    yOffset: customModel?.yOffset ?? 0,
    yawOffsetDeg: customModel?.yawOffsetDeg ?? 0,
  });
  customTransformRef.current = {
    scale: customModel?.scale ?? 1,
    yOffset: customModel?.yOffset ?? 0,
    yawOffsetDeg: customModel?.yawOffsetDeg ?? 0,
  };

  const customModelId = customModel?.id ?? null;
  const customModelName = customModel?.mainFileName ?? customModel?.name ?? 'model.glb';
  const customModelRevision = customModel?.revision ?? customModel?.uploadedAt ?? 0;
  const activePackId = animSettings?.activePackId ?? null;
  const enableRetargetKey = animSettings ? `${animSettings.enableRetargeting}_${animSettings.preferUploadedClips}_${animSettings.stripRootMotion}` : 'default';

  useEffect(() => {
    const objKind = sceneObject?.kind;
    if (subject === 'scene_object' && objKind) {
      setDist(objKind === 'tree' || objKind === 'tower' ? 12.5 : objKind === 'cabin' ? 12 : objKind === 'crate' ? 4.8 : 7.5);
    } else {
      setDist(subject === 'tree' ? 11.5 : subject === 'house' ? 13.5 : subject === 'vehicle' ? 6.5 : 4.2);
    }
  }, [subject, sceneObject?.kind]);

  // Lightweight transform-only update (zero WebGL teardown when dragging sliders)
  useEffect(() => {
    if (!customRootRef.current || !customSettledRef.current) return;
    applySettledGltfTransform(
      customRootRef.current,
      customSettledRef.current,
      customModel?.scale ?? 1,
      customModel?.yOffset ?? 0,
      customModel?.yawOffsetDeg ?? 0
    );
  }, [customModel?.scale, customModel?.yOffset, customModel?.yawOffsetDeg]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setErrorText(null);
    setAdviceText(null);
    setIsLoadingModel(false);
    customRootRef.current = null;
    customSettledRef.current = null;

    const w = Math.max(120, el.clientWidth || 320);
    const h = Math.max(120, el.clientHeight || 240);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    } catch {
      setErrorText('3D preview unavailable on this device (WebGL context limit reached).');
      setAdviceText('Close other 3D tabs or reload the page.');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = TIME_OF_DAY_PRESETS[timeOfDay].exposure;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      setErrorText('WebGL preview paused (GPU context lost).');
      setAdviceText('Tap another tab or reload to restore the 3D preview.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const scene = new THREE.Scene();
    const spec = TIME_OF_DAY_PRESETS[timeOfDay];
    scene.background = new THREE.Color(spec.skyColor);
    let envTex: THREE.Texture | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      pmrem.dispose();
    } catch {
      // Fallback gracefully to direct lights if PMREM is unsupported
    }

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 180);

    // Lighting matching selected Time of Day
    const hemi = new THREE.HemisphereLight(spec.hemiSky, spec.hemiGround, spec.hemiIntensity);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(spec.sunColor, spec.sunIntensity);
    sun.position.set(spec.sunPos[0] * 0.4, spec.sunPos[1] * 0.4, spec.sunPos[2] * 0.4);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(spec.rimColor, spec.rimIntensity);
    rim.position.set(-10, 8, -12);
    scene.add(rim);

    // Ground turntable disc
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(subject === 'house' ? 8 : 5.5, subject === 'house' ? 8.3 : 5.8, 0.18, 32),
      new THREE.MeshStandardMaterial({ color: timeOfDay === 'day' ? 0x5c6852 : 0x20272e, roughness: 0.92 })
    );
    disc.position.y = -0.09;
    scene.add(disc);

    const textures = createProceduralTextures(4);
    const stage = new THREE.Group();
    scene.add(stage);

    let disposed = false;
    let loadToken = 0;
    let frameId = 0;
    let mixer: THREE.AnimationMixer | null = null;
    let heroRig: ReturnType<typeof createHumanRig> | null = null;
    let customUpdate: ((dt: number, t: number) => void) | null = null;
    let lookTargetY = 1.0;

    if (subject === 'hero') {
      lookTargetY = 1.0;
      if (customModelId) {
        const myToken = ++loadToken;
        setIsLoadingModel(true);
        void (async () => {
          try {
            const bundle = await loadModelBundle(customModelId, customModelName);
            if (disposed || myToken !== loadToken) return;
            if (!bundle) {
              setIsLoadingModel(false);
              setErrorText('Saved model file is missing from browser storage.');
              setAdviceText('Re-upload the model or delete this entry and revert to default.');
              return;
            }

            const targetH = gender === 'woman' ? 1.68 : 1.8;
            const parsed = await parseModelBundle(bundle, {
              targetHeight: targetH,
              renderer,
              castShadow: false,
              maxAnisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
            });
            if (disposed || myToken !== loadToken) {
              if (parsed.root) disposeObject3D(parsed.root);
              return;
            }

            setIsLoadingModel(false);
            if (!parsed.ok || !parsed.root || !parsed.settled) {
              setErrorText(parsed.error || 'Could not parse uploaded 3D model.');
              setAdviceText(parsed.advice?.[0] ?? null);
              return;
            }

            // Guarantee previous contents on stage are completely cleared before adding new model
            while (stage.children.length > 0) {
              const old = stage.children[0];
              stage.remove(old);
              disposeObject3D(old);
            }

            customRootRef.current = parsed.root;
            customSettledRef.current = parsed.settled;
            const tr = customTransformRef.current;
            applySettledGltfTransform(parsed.root, parsed.settled, tr.scale, tr.yOffset, tr.yawOffsetDeg);
            stage.add(parsed.root);

            // Auto-frame preview camera so model is NEVER invisible or cut off
            stage.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(parsed.root);
            if (!box.isEmpty()) {
              const size = new THREE.Vector3();
              const center = new THREE.Vector3();
              box.getSize(size);
              box.getCenter(center);
              lookTargetY = Math.max(0.4, center.y);
              const maxSpan = Math.max(size.x, size.y, size.z, 1.0);
              const idealDist = Math.max(2.6, Math.min(18, maxSpan * 2.15));
              setDist(idealDist);
            }

            const effectiveSettings = animSettingsRef.current;
            let packClips: THREE.AnimationClip[] = [];
            if (effectiveSettings.activePackId) {
              const packBundle = await loadModelBundle(effectiveSettings.activePackId, 'anim_pack.glb');
              if (packBundle) {
                const packParsed = await parseModelBundle(packBundle, {
                  targetHeight: 1.8,
                  castShadow: false,
                  maxAnisotropy: 1,
                });
                if (packParsed.root) disposeObject3D(packParsed.root);
                if (packParsed.ok && packParsed.animations) {
                  packClips = packParsed.animations;
                }
              }
            }
            if (disposed || myToken !== loadToken) return;

            const bundleCtrl = createRetargetedAnimationController(
              parsed.root,
              parsed.animations ?? [],
              packClips,
              effectiveSettings
            );
            retargetRef.current = bundleCtrl;
            if (bundleCtrl.mixer) {
              mixer = bundleCtrl.mixer;
              setRetargetedAction(bundleCtrl, previewActionRef.current, {
                blendSec: effectiveSettings.blendDuration,
                restart: true,
              });
            }
            onRetargetInfoRef.current?.({
              profile: bundleCtrl.profile,
              sourceByAction: bundleCtrl.sourceByAction,
            });
          } catch (err) {
            if (!disposed && myToken === loadToken) {
              setIsLoadingModel(false);
              setErrorText(err instanceof Error ? err.message : 'Failed to load uploaded 3D model.');
              setAdviceText('Re-export as an uncompressed binary .glb and upload again.');
            }
          }
        })();
      } else {
        onRetargetInfoRef.current?.(null);
        heroRig = createHumanRig({
          gender,
          dressCode,
          shadowTexture: textures.contactShadow,
          fabricBump: textures.fabricBump,
          skinBump: textures.skinBump,
          includeAllWeapons: true,
        });
        if (heroRig.weaponMeshes.rifle) heroRig.weaponMeshes.rifle.visible = true;
        stage.add(heroRig.root);
      }
    } else if (subject === 'tree') {
      lookTargetY = 4.6;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.44, 8.6, 10),
        new THREE.MeshStandardMaterial({
          map: textures.treeBark,
          normalMap: textures.treeBarkNormal,
          roughness: 0.94,
        })
      );
      trunk.position.y = 4.3;
      stage.add(trunk);
      const bMat = new THREE.MeshStandardMaterial({
        map: textures.pineBough,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
      });
      const tiers = [
        { y: 3.7, span: 3.4, count: 5, off: 0 },
        { y: 5.5, span: 2.9, count: 5, off: 0.5 },
        { y: 7.2, span: 2.2, count: 4, off: 0.25 },
        { y: 8.6, span: 1.6, count: 4, off: 0.7 },
      ];
      for (const tr of tiers) {
        for (let k = 0; k < tr.count; k++) {
          const card = new THREE.PlaneGeometry(tr.span * 0.9, tr.span);
          card.translate(0, -tr.span * 0.44, 0);
          card.rotateX(-Math.PI * 0.5 + 0.52);
          card.rotateY((k / tr.count) * Math.PI * 2 + tr.off);
          const m = new THREE.Mesh(card, bMat);
          m.position.y = tr.y;
          stage.add(m);
        }
      }
    } else if (subject === 'house') {
      lookTargetY = 2.0;
      const wallMat = new THREE.MeshStandardMaterial({
        map: textures.woodCabin,
        normalMap: textures.woodCabinNormal,
        roughness: 0.84,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 5.4), wallMat);
      body.position.y = 1.6;
      stage.add(body);
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.84 });
      const rL = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.24, 3.6), roofMat);
      rL.position.set(0, 3.7, -1.5);
      rL.rotation.x = -0.34;
      const rR = rL.clone();
      rR.position.z = 1.5;
      rR.rotation.x = 0.34;
      stage.add(rL, rR);
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x4b4c4e, roughness: 0.92 }));
      chim.position.set(-1.9, 4.3, -1.1);
      stage.add(chim);
      const winMat = new THREE.MeshStandardMaterial({ color: 0x1e2c38, emissive: 0xffb35c, emissiveIntensity: timeOfDay === 'day' ? 0.08 : 0.85 });
      for (const wx of [-1.7, 1.7]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 0.14), winMat);
        win.position.set(wx, 1.75, 2.74);
        stage.add(win);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.12), new THREE.MeshStandardMaterial({ color: 0x463120, roughness: 0.75 }));
      door.position.set(0, 1.0, 2.74);
      stage.add(door);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 1.8), new THREE.MeshStandardMaterial({ map: textures.woodFloor, roughness: 0.86 }));
      porch.position.set(0, 0.08, 3.55);
      stage.add(porch);
      const pLight = new THREE.PointLight(0xffb45c, 16 * spec.lampFactor, 14);
      pLight.position.set(0, 2.2, 3.6);
      stage.add(pLight);
    } else if (subject === 'vehicle') {
      lookTargetY = 0.9;
      const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0x26384a, roughness: 0.24, metalness: 0.65, clearcoat: 0.85, clearcoatRoughness: 0.12 });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.4), bodyMat);
      lower.position.y = 0.65;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.56, 2.3), new THREE.MeshStandardMaterial({ color: 0x16222c, roughness: 0.12, metalness: 0.8 }));
      cab.position.set(0, 1.22, -0.2);
      stage.add(lower, cab);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.85 });
      for (const wx of [-0.95, 0.95]) {
        for (const wz of [-1.4, 1.4]) {
          const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 16), wheelMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(wx, 0.36, wz);
          stage.add(wh);
        }
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffe099, emissiveIntensity: 2.0 }));
      hl.position.set(-0.62, 0.68, 2.22);
      const hr = hl.clone();
      hr.position.x = 0.62;
      stage.add(hl, hr);
    } else if (subject === 'custom_code' && customCode.trim()) {
      lookTargetY = 1.6;
      const previewApi = {
        THREE,
        group: stage,
        log: () => {},
        groundHeightAt: () => 0,
        teleportPlayer: () => {},
        setPlayRadius: () => {},
        addCollider: () => {},
        addMinimapRect: () => {},
        addBox: (o: { x: number; y: number; z: number; w: number; h: number; d: number; color?: string | number; roughness?: number; metalness?: number }) => {
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(o.w, o.h, o.d),
            new THREE.MeshStandardMaterial({ color: o.color ?? 0x5c6773, roughness: o.roughness ?? 0.72, metalness: o.metalness ?? 0.15 })
          );
          m.position.set(o.x, o.y, o.z);
          stage.add(m);
          return m;
        },
        addLight: (o: { x: number; y: number; z: number; color?: string | number; intensity?: number; distance?: number }) => {
          const pl = new THREE.PointLight(o.color ?? 0xffb35c, o.intensity ?? 18, o.distance ?? 20);
          pl.position.set(o.x, o.y, o.z);
          stage.add(pl);
          return pl;
        },
        onUpdate: (fn: (dt: number, t: number, p: THREE.Vector3) => void) => {
          customUpdate = (dt, t) => fn(dt, t, new THREE.Vector3());
        },
        onCleanup: () => {},
      };
      try {
        const fn = new Function('api', `"use strict";\n${customCode}`);
        fn(previewApi);
        const box = new THREE.Box3().setFromObject(stage);
        if (!box.isEmpty()) {
          const c = new THREE.Vector3();
          box.getCenter(c);
          lookTargetY = Math.max(0.8, c.y);
          stage.position.set(-c.x, 0, -c.z);
        }
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : 'Preview error');
      }
    } else if (subject === 'scene_object' && sceneObject) {
      const previewCopy: SceneObjectRecord = { ...sceneObject, x: 0, z: 0 };
      const built = buildSceneObjectMesh(previewCopy, textures, 0);
      stage.add(built.group);
      const box = new THREE.Box3().setFromObject(built.group);
      if (!box.isEmpty()) {
        const c = new THREE.Vector3();
        box.getCenter(c);
        lookTargetY = Math.max(0.7, c.y);
      }
    }

    let last = performance.now();
    let elapsed = 0;
    const render = () => {
      if (disposed || contextLost) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;

      const actState = previewActionRef.current;
      actionTimeRef.current += dt * animSettingsRef.current.playbackSpeed;

      if (heroRig) {
        const previewSpeed =
          actState === 'sprint' ? 1.35 : actState === 'run' ? 0.95 : actState === 'walk' || actState === 'crouch_walk' ? 0.55 : 0;
        animateHumanRig(heroRig, {
          phase: actionTimeRef.current * (previewSpeed > 0 ? 7.5 * previewSpeed : 1.4),
          speedNorm: previewSpeed,
          isGrounded: actState !== 'jump',
          isCrouching: actState === 'crouch_idle' || actState === 'crouch_walk',
          isAiming: actState === 'aim' || actState === 'shoot',
          recoil: actState === 'shoot' ? 0.6 : 0,
          meleeSwing: actState === 'melee' ? 0.8 : 0,
          deadProgress: actState === 'death' ? Math.min(1, actionTimeRef.current / 0.8) : 0,
          hasWeapon: true,
          dt,
          actionState: actState,
          actionTime: actionTimeRef.current,
        });
      }
      if (retargetRef.current?.mixer) {
        setRetargetedAction(retargetRef.current, actState, {
          blendSec: animSettingsRef.current.blendDuration,
          timeScale: 1.0,
        });
        retargetRef.current.mixer.update(dt * animSettingsRef.current.playbackSpeed);
      } else if (mixer) {
        mixer.update(dt * animSettingsRef.current.playbackSpeed);
      }
      if (customUpdate) {
        try {
          customUpdate(dt, elapsed);
        } catch {
          customUpdate = null;
        }
      }

      const v = viewRef.current;
      const cx = Math.sin(v.yaw) * Math.cos(v.pitch) * v.dist;
      const cy = lookTargetY + Math.sin(v.pitch) * v.dist;
      const cz = Math.cos(v.yaw) * Math.cos(v.pitch) * v.dist;
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, lookTargetY, 0);

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(render);
    };
    frameId = requestAnimationFrame(render);

    const ro = new ResizeObserver(() => {
      if (!el || disposed) return;
      const nw = Math.max(120, el.clientWidth);
      const nh = Math.max(120, el.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    });
    ro.observe(el);

    return () => {
      disposed = true;
      loadToken++;
      cancelAnimationFrame(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      customRootRef.current = null;
      customSettledRef.current = null;
      retargetRef.current = null;
      if (mixer) {
        mixer.stopAllAction();
        mixer = null;
      }
      disposeObject3D(stage);
      disposeObject3D(disc);
      if (envTex) envTex.dispose();
      textures.dispose();
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        // ignore
      }
    };
  }, [subject, gender, dressCode, customModelId, customModelName, customModelRevision, activePackId, enableRetargetKey, timeOfDay, customCode, sceneObject]);

  return (
    <div className={`relative w-full overflow-hidden rounded-lg border border-white/12 bg-[#070b10] ${heightClass}`}>
      <div
        ref={containerRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          setYaw((y) => y - dx * 0.01);
          setPitch((p) => Math.max(-0.2, Math.min(1.15, p + dy * 0.008)));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onWheel={(e) => {
          e.preventDefault();
          setDist((d) => Math.max(1.8, Math.min(30, d + e.deltaY * 0.01)));
        }}
      />

      <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
        3D Preview · Drag to rotate
      </div>

      <button
        type="button"
        onClick={() => {
          setYaw(0.55);
          setPitch(0.24);
        }}
        aria-label="Reset camera"
        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-black/65 text-slate-300 hover:border-amber-400/60 hover:text-amber-300"
      >
        <RotateCcw className="h-3 w-3" />
      </button>

      {isLoadingModel && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
          <div className="flex items-center gap-2 rounded-lg border border-amber-400/35 bg-[#0c131b]/95 px-3 py-2 text-xs text-amber-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Decoding 3D model...
          </div>
        </div>
      )}

      {errorText && (
        <div className="absolute inset-x-2 bottom-2 rounded-lg border border-red-400/40 bg-red-950/95 px-3 py-2 text-[11px] text-red-100">
          <div className="font-semibold">{errorText}</div>
          {adviceText && <div className="mt-0.5 text-[10px] text-red-200/90">{adviceText}</div>}
        </div>
      )}
    </div>
  );
};
