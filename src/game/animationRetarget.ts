import * as THREE from 'three';
import { ActionState, AnimationSettings, DEFAULT_ANIMATION_SETTINGS } from './types';

export type CanonicalBone =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot';

export const CANONICAL_BONES: CanonicalBone[] = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot',
];

const ANIM_SETTINGS_KEY = 'hidden_underworld_anim_settings_v1';
const ANIM_PACKS_META_KEY = 'hidden_underworld_anim_packs_v1';

export function loadAnimationSettings(): AnimationSettings {
  try {
    const raw = localStorage.getItem(ANIM_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ANIMATION_SETTINGS };
    const p = JSON.parse(raw) as Partial<AnimationSettings>;
    return {
      enableRetargeting: typeof p.enableRetargeting === 'boolean' ? p.enableRetargeting : true,
      preferUploadedClips: typeof p.preferUploadedClips === 'boolean' ? p.preferUploadedClips : true,
      playbackSpeed:
        typeof p.playbackSpeed === 'number'
          ? Math.max(0.4, Math.min(2.0, p.playbackSpeed))
          : 1.0,
      blendDuration:
        typeof p.blendDuration === 'number'
          ? Math.max(0.04, Math.min(0.5, p.blendDuration))
          : 0.16,
      stripRootMotion: typeof p.stripRootMotion === 'boolean' ? p.stripRootMotion : true,
      activePackId: typeof p.activePackId === 'string' ? p.activePackId : null,
    };
  } catch {
    return { ...DEFAULT_ANIMATION_SETTINGS };
  }
}

export function saveAnimationSettings(s: AnimationSettings): void {
  try {
    localStorage.setItem(ANIM_SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAnimPacksMeta(): Array<{
  id: string;
  name: string;
  sizeBytes: number;
  clipNames: string[];
  mappedActions: Partial<Record<ActionState, string>>;
  uploadedAt: number;
}> {
  try {
    const raw = localStorage.getItem(ANIM_PACKS_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAnimPacksMeta(
  list: Array<{
    id: string;
    name: string;
    sizeBytes: number;
    clipNames: string[];
    mappedActions: Partial<Record<ActionState, string>>;
    uploadedAt: number;
  }>
): void {
  try {
    localStorage.setItem(ANIM_PACKS_META_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

// Normalize bone names across Mixamo, Unity, Unreal/MetaHuman, Blender Rigify, VRM, RPM, Quaternius
function normalizeBoneName(name: string): string {
  return name
    .replace(/^mixamorig\d*:?/i, '')
    .replace(/^bip\d+[\s_:]*/i, '')
    .replace(/^j_bip_[clr]_/i, '')
    .replace(/^(def|org|mch)[-_.]/i, '')
    .replace(/^armature[_:./|]/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const BONE_PATTERNS: Record<CanonicalBone, RegExp[]> = {
  hips: [/^(hips|pelvis|root|hip|cog|centreofgravity|spine00|torso)$/],
  spine: [/^(spine|spine0?1|lowerback|abdomen|waist|belly)$/],
  chest: [/^(chest|upperchest|spine0?2|spine0?3|upperbody|ribcage)$/],
  neck: [/^(neck|neck0?1|cervical)$/],
  head: [/^(head|head0?1|cranium|skull)$/],
  leftShoulder: [/^(leftshoulder|shoulderl|claviclel|lclavicle|lshoulder|leftclavicle)$/],
  leftUpperArm: [/^(leftarm|leftupperarm|upperarml|lupperarm|larm|arml|shoulderleft|leftuparm|upparml)$/],
  leftLowerArm: [/^(leftforearm|leftlowerarm|lowerarml|forearml|lforearm|llowerarm|lelbow|leftelbow)$/],
  leftHand: [/^(lefthand|handl|lhand|lwrist|leftwrist)$/],
  rightShoulder: [/^(rightshoulder|shoulderr|clavicler|rclavicle|rshoulder|rightclavicle)$/],
  rightUpperArm: [/^(rightarm|rightupperarm|upperarmr|rupperarm|rarm|armr|shoulderright|rightuparm|upparmr)$/],
  rightLowerArm: [/^(rightforearm|rightlowerarm|lowerarmr|forearmr|rforearm|rlowerarm|relbow|rightelbow)$/],
  rightHand: [/^(righthand|handr|rhand|rwrist|rightwrist)$/],
  leftUpperLeg: [/^(leftupleg|leftupperleg|leftthigh|thighl|uplegl|upperlegl|lthigh|lupleg|lupperleg|leftlegupper)$/],
  leftLowerLeg: [/^(leftleg|leftlowerleg|leftcalf|leftshin|calfl|shinl|lowerlegl|legl|lcalf|lshin|lleg|llowerleg)$/],
  leftFoot: [/^(leftfoot|footl|lfoot|lankle|leftankle)$/],
  rightUpperLeg: [/^(rightupleg|rightupperleg|rightthigh|thighr|uplegr|upperlegr|rthigh|rupleg|rupperleg|rightlegupper)$/],
  rightLowerLeg: [/^(rightleg|rightlowerleg|rightcalf|rightshin|calfr|shinr|lowerlegr|legr|rcalf|rshin|rleg|rlowerleg)$/],
  rightFoot: [/^(rightfoot|footr|rfoot|rankle|rightankle)$/],
};

function guessSide(raw: string): 'l' | 'r' | null {
  const s = raw.toLowerCase();
  if (/(^|[^a-z])(left|l)([^a-z]|$)/.test(s) || /^left/.test(s) || /_l\b|\.l\b/.test(s)) return 'l';
  if (/(^|[^a-z])(right|r)([^a-z]|$)/.test(s) || /^right/.test(s) || /_r\b|\.r\b/.test(s)) return 'r';
  return null;
}

export function resolveCanonicalBoneName(rawName: string): CanonicalBone | null {
  const norm = normalizeBoneName(rawName);
  if (!norm) return null;

  for (const bone of CANONICAL_BONES) {
    for (const re of BONE_PATTERNS[bone]) {
      if (re.test(norm)) return bone;
    }
  }

  // Fallback fuzzy match for unusual rigs
  const side = guessSide(rawName);
  if (/hip|pelvis/.test(norm)) return 'hips';
  if (/head/.test(norm) && !/top|end|nub/.test(norm)) return 'head';
  if (/neck/.test(norm)) return 'neck';
  if (/upperchest|chest/.test(norm)) return 'chest';
  if (/spine/.test(norm)) return 'spine';

  if (side === 'l') {
    if (/clavicle|shoulder/.test(norm) && !/arm/.test(norm)) return 'leftShoulder';
    if (/forearm|lowerarm|elbow/.test(norm)) return 'leftLowerArm';
    if (/upperarm|uparm|arm/.test(norm) && !/end|roll|twist/.test(norm)) return 'leftUpperArm';
    if (/hand|wrist/.test(norm) && !/end|thumb|index|middle|ring|pinky/.test(norm)) return 'leftHand';
    if (/thigh|upleg|upperleg/.test(norm) && !/roll|twist/.test(norm)) return 'leftUpperLeg';
    if (/calf|shin|lowerleg|knee/.test(norm) && !/roll|twist/.test(norm)) return 'leftLowerLeg';
    if (/foot|ankle/.test(norm) && !/toe|end/.test(norm)) return 'leftFoot';
  }
  if (side === 'r') {
    if (/clavicle|shoulder/.test(norm) && !/arm/.test(norm)) return 'rightShoulder';
    if (/forearm|lowerarm|elbow/.test(norm)) return 'rightLowerArm';
    if (/upperarm|uparm|arm/.test(norm) && !/end|roll|twist/.test(norm)) return 'rightUpperArm';
    if (/hand|wrist/.test(norm) && !/end|thumb|index|middle|ring|pinky/.test(norm)) return 'rightHand';
    if (/thigh|upleg|upperleg/.test(norm) && !/roll|twist/.test(norm)) return 'rightUpperLeg';
    if (/calf|shin|lowerleg|knee/.test(norm) && !/roll|twist/.test(norm)) return 'rightLowerLeg';
    if (/foot|ankle/.test(norm) && !/toe|end/.test(norm)) return 'rightFoot';
  }

  return null;
}

export interface SkeletonRetargetProfile {
  rigType: 'mixamo' | 'unreal' | 'unity' | 'blender' | 'vrm' | 'generic' | 'static';
  boneMap: Partial<Record<CanonicalBone, THREE.Object3D>>;
  restQuat: Partial<Record<CanonicalBone, THREE.Quaternion>>;
  restPos: Partial<Record<CanonicalBone, THREE.Vector3>>;
  mappedCount: number;
  coveragePct: number;
  isRetargetable: boolean;
}

export function mapSkeletonBones(root: THREE.Object3D): SkeletonRetargetProfile {
  const boneMap: Partial<Record<CanonicalBone, THREE.Object3D>> = {};
  const restQuat: Partial<Record<CanonicalBone, THREE.Quaternion>> = {};
  const restPos: Partial<Record<CanonicalBone, THREE.Vector3>> = {};
  let rawBoneCount = 0;
  let mixamoHits = 0;
  let unrealHits = 0;
  let blenderHits = 0;
  let vrmHits = 0;

  const inspectCandidate = (obj: THREE.Object3D) => {
    if (!obj.name) return;
    if (/mixamorig/i.test(obj.name)) mixamoHits++;
    if (/(pelvis|clavicle_[lr]|upperarm_[lr]|calf_[lr])/i.test(obj.name)) unrealHits++;
    if (/^(DEF|ORG)-/i.test(obj.name) || /\.[LR]$/.test(obj.name)) blenderHits++;
    if (/^J_Bip_/i.test(obj.name)) vrmHits++;

    const canon = resolveCanonicalBoneName(obj.name);
    if (canon && !boneMap[canon]) {
      boneMap[canon] = obj;
      restQuat[canon] = obj.quaternion.clone();
      restPos[canon] = obj.position.clone();
    }
  };

  // Prefer actual THREE.Bone objects first (SkinnedMesh rigs)
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      rawBoneCount++;
      inspectCandidate(obj);
    }
  });

  // Fallback to named hierarchy groups (for non-skinned procedural or DAE/OBJ rigs)
  if (Object.keys(boneMap).length < 4) {
    root.traverse((obj) => {
      if (obj !== root && !(obj as THREE.Mesh).isMesh) {
        inspectCandidate(obj);
      }
    });
  }

  const mappedCount = Object.keys(boneMap).length;
  const coveragePct = Math.round((mappedCount / CANONICAL_BONES.length) * 100);
  const rigType: SkeletonRetargetProfile['rigType'] =
    mappedCount < 4
      ? 'static'
      : mixamoHits >= 3
      ? 'mixamo'
      : unrealHits >= 3
      ? 'unreal'
      : vrmHits >= 3
      ? 'vrm'
      : blenderHits >= 3
      ? 'blender'
      : rawBoneCount >= 10
      ? 'unity'
      : 'generic';

  return {
    rigType,
    boneMap,
    restQuat,
    restPos,
    mappedCount,
    coveragePct,
    isRetargetable: mappedCount >= 5 && Boolean(boneMap.hips || boneMap.spine || boneMap.leftUpperArm || boneMap.leftUpperLeg),
  };
}

/**
 * Classifies any uploaded animation clip name into our canonical ActionState slots.
 */
export function classifyActionFromClipName(name: string): ActionState | null {
  const n = name.toLowerCase();
  if (/death|dead|die|dying|fall_back|knockout/.test(n)) return 'death';
  if (/crouch.*walk|sneak|stalk/.test(n)) return 'crouch_walk';
  if (/crouch|kneel|duck|stealth/.test(n)) return 'crouch_idle';
  if (/sprint|dash|fast.?run/.test(n)) return 'sprint';
  if (/reload|mag/.test(n)) return 'reload';
  if (/throw|grenade|toss/.test(n)) return 'throw_grenade';
  if (/melee|punch|slash|kick|strike|stab|attack/.test(n)) return 'melee';
  if (/heal|medkit|bandage|inject|first.?aid/.test(n)) return 'heal';
  if (/driv|sit|car|steer|seat/.test(n)) return 'drive';
  if (/interact|pickup|grab|loot|open|use/.test(n)) return 'interact';
  if (/shoot|fire|blast|recoil/.test(n)) return 'shoot';
  if (/aim|ads|iron|sight|scope/.test(n)) return 'aim';
  if (/jump|leap|hop|air|fall/.test(n)) return 'jump';
  if (/run|jog/.test(n)) return 'run';
  if (/walk|march|stride/.test(n)) return 'walk';
  if (/idle|breath|stand|wait|ready/.test(n)) return 'idle';
  return null;
}

/**
 * Retargets an external AnimationClip (from ANY humanoid rig or shared animation pack)
 * onto the target character's skeleton by remapping canonical bone names, stripping
 * horizontal root motion if requested, and preserving local rest poses.
 */
export function retargetExternalClipToTarget(
  sourceClip: THREE.AnimationClip,
  targetProfile: SkeletonRetargetProfile,
  options: { stripRootMotion?: boolean; targetName?: string } = {}
): THREE.AnimationClip | null {
  const { stripRootMotion = true, targetName } = options;
  const newTracks: THREE.KeyframeTrack[] = [];

  for (const track of sourceClip.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const rawNodeName = track.name.slice(0, dotIdx);
    const propertyPath = track.name.slice(dotIdx); // e.g. ".quaternion", ".position"

    const canon = resolveCanonicalBoneName(rawNodeName);
    if (!canon) continue;
    const targetBone = targetProfile.boneMap[canon];
    if (!targetBone) continue;

    // Only retarget rotations for all bones + optional hips vertical position (keeps proportions intact!)
    if (propertyPath === '.quaternion') {
      const cloned = track.clone();
      cloned.name = `${targetBone.name}.quaternion`;
      newTracks.push(cloned);
    } else if (propertyPath === '.position' && canon === 'hips') {
      const restP = targetProfile.restPos.hips ?? new THREE.Vector3();
      const values = new Float32Array(track.values.length);
      const baseX = track.values[0] ?? 0;
      const baseY = track.values[1] ?? 0;
      const baseZ = track.values[2] ?? 0;

      // Scale vertical bob proportionally relative to target hips height
      const scaleRatio = Math.max(0.005, Math.min(2.5, Math.abs(restP.y) > 0.05 && Math.abs(baseY) > 0.05 ? restP.y / baseY : 1));
      for (let i = 0; i < track.values.length; i += 3) {
        values[i] = stripRootMotion ? restP.x : restP.x + (track.values[i] - baseX) * scaleRatio;
        values[i + 1] = restP.y + (track.values[i + 1] - baseY) * scaleRatio;
        values[i + 2] = stripRootMotion ? restP.z : restP.z + (track.values[i + 2] - baseZ) * scaleRatio;
      }
      newTracks.push(new THREE.VectorKeyframeTrack(`${targetBone.name}.position`, Array.from(track.times), Array.from(values)));
    }
  }

  if (newTracks.length === 0) return null;
  const clip = new THREE.AnimationClip(targetName || sourceClip.name, sourceClip.duration, newTracks);
  clip.optimize();
  return clip;
}

// ---------- Shared Procedural Humanoid Animation Library (16 Full Actions!) ----------
// Every pose uses rest-pose-relative Euler deltas (radians) so it adapts to ANY rig's T-pose/A-pose.

interface BoneEuler {
  x?: number;
  y?: number;
  z?: number;
}

interface KeyframePose {
  t: number;
  hipsY?: number; // meters relative to target rest Y (scaled dynamically)
  bones: Partial<Record<CanonicalBone, BoneEuler>>;
}

const SHARED_ACTION_SPECS: Record<ActionState, { duration: number; loop: boolean; frames: KeyframePose[] }> = {
  idle: {
    duration: 2.6,
    loop: true,
    frames: [
      { t: 0, hipsY: 0, bones: { spine: { x: 0.03 }, chest: { x: 0.02 }, leftUpperArm: { x: 0.06, z: -0.14 }, rightUpperArm: { x: 0.08, z: 0.14 }, leftLowerArm: { x: -0.26 }, rightLowerArm: { x: -0.28 } } },
      { t: 1.3, hipsY: 0.014, bones: { spine: { x: 0.01, y: 0.02 }, chest: { x: -0.02 }, head: { x: -0.02, y: -0.04 }, leftUpperArm: { x: 0.03, z: -0.12 }, rightUpperArm: { x: 0.05, z: 0.12 }, leftLowerArm: { x: -0.3 }, rightLowerArm: { x: -0.32 } } },
      { t: 2.6, hipsY: 0, bones: { spine: { x: 0.03 }, chest: { x: 0.02 }, leftUpperArm: { x: 0.06, z: -0.14 }, rightUpperArm: { x: 0.08, z: 0.14 }, leftLowerArm: { x: -0.26 }, rightLowerArm: { x: -0.28 } } },
    ],
  },
  walk: {
    duration: 1.0,
    loop: true,
    frames: [
      { t: 0.0, hipsY: -0.015, bones: { spine: { x: 0.05, y: 0.07 }, chest: { y: 0.05 }, leftUpperLeg: { x: -0.45 }, leftLowerLeg: { x: 0.16 }, rightUpperLeg: { x: 0.36 }, rightLowerLeg: { x: 0.32 }, leftUpperArm: { x: 0.34, z: -0.1 }, rightUpperArm: { x: -0.34, z: 0.1 }, leftLowerArm: { x: -0.25 }, rightLowerArm: { x: -0.3 } } },
      { t: 0.25, hipsY: 0.025, bones: { spine: { x: 0.04, y: 0 }, leftUpperLeg: { x: 0.05 }, leftLowerLeg: { x: 0.08 }, rightUpperLeg: { x: -0.1 }, rightLowerLeg: { x: 0.56 }, leftUpperArm: { x: 0.02, z: -0.1 }, rightUpperArm: { x: -0.02, z: 0.1 }, leftLowerArm: { x: -0.22 }, rightLowerArm: { x: -0.24 } } },
      { t: 0.5, hipsY: -0.015, bones: { spine: { x: 0.05, y: -0.07 }, chest: { y: -0.05 }, leftUpperLeg: { x: 0.36 }, leftLowerLeg: { x: 0.32 }, rightUpperLeg: { x: -0.45 }, rightLowerLeg: { x: 0.16 }, leftUpperArm: { x: -0.34, z: -0.1 }, rightUpperArm: { x: 0.34, z: 0.1 }, leftLowerArm: { x: -0.3 }, rightLowerArm: { x: -0.25 } } },
      { t: 0.75, hipsY: 0.025, bones: { spine: { x: 0.04, y: 0 }, leftUpperLeg: { x: -0.1 }, leftLowerLeg: { x: 0.56 }, rightUpperLeg: { x: 0.05 }, rightLowerLeg: { x: 0.08 }, leftUpperArm: { x: -0.02, z: -0.1 }, rightUpperArm: { x: 0.02, z: 0.1 }, leftLowerArm: { x: -0.24 }, rightLowerArm: { x: -0.22 } } },
      { t: 1.0, hipsY: -0.015, bones: { spine: { x: 0.05, y: 0.07 }, chest: { y: 0.05 }, leftUpperLeg: { x: -0.45 }, leftLowerLeg: { x: 0.16 }, rightUpperLeg: { x: 0.36 }, rightLowerLeg: { x: 0.32 }, leftUpperArm: { x: 0.34, z: -0.1 }, rightUpperArm: { x: -0.34, z: 0.1 }, leftLowerArm: { x: -0.25 }, rightLowerArm: { x: -0.3 } } },
    ],
  },
  run: {
    duration: 0.68,
    loop: true,
    frames: [
      { t: 0.0, hipsY: -0.03, bones: { spine: { x: 0.18, y: 0.11 }, chest: { y: 0.08 }, head: { x: -0.12 }, leftUpperLeg: { x: -0.78 }, leftLowerLeg: { x: 0.25 }, rightUpperLeg: { x: 0.62 }, rightLowerLeg: { x: 0.85 }, leftUpperArm: { x: 0.62, z: -0.14 }, rightUpperArm: { x: -0.68, z: 0.14 }, leftLowerArm: { x: -0.95 }, rightLowerArm: { x: -1.05 } } },
      { t: 0.17, hipsY: 0.055, bones: { spine: { x: 0.16 }, head: { x: -0.1 }, leftUpperLeg: { x: -0.1 }, leftLowerLeg: { x: 0.35 }, rightUpperLeg: { x: -0.2 }, rightLowerLeg: { x: 1.0 }, leftUpperArm: { x: 0.08, z: -0.14 }, rightUpperArm: { x: -0.08, z: 0.14 }, leftLowerArm: { x: -0.9 }, rightLowerArm: { x: -0.9 } } },
      { t: 0.34, hipsY: -0.03, bones: { spine: { x: 0.18, y: -0.11 }, chest: { y: -0.08 }, head: { x: -0.12 }, leftUpperLeg: { x: 0.62 }, leftLowerLeg: { x: 0.85 }, rightUpperLeg: { x: -0.78 }, rightLowerLeg: { x: 0.25 }, leftUpperArm: { x: -0.68, z: -0.14 }, rightUpperArm: { x: 0.62, z: 0.14 }, leftLowerArm: { x: -1.05 }, rightLowerArm: { x: -0.95 } } },
      { t: 0.51, hipsY: 0.055, bones: { spine: { x: 0.16 }, head: { x: -0.1 }, leftUpperLeg: { x: -0.2 }, leftLowerLeg: { x: 1.0 }, rightUpperLeg: { x: -0.1 }, rightLowerLeg: { x: 0.35 }, leftUpperArm: { x: -0.08, z: -0.14 }, rightUpperArm: { x: 0.08, z: 0.14 }, leftLowerArm: { x: -0.9 }, rightLowerArm: { x: -0.9 } } },
      { t: 0.68, hipsY: -0.03, bones: { spine: { x: 0.18, y: 0.11 }, chest: { y: 0.08 }, head: { x: -0.12 }, leftUpperLeg: { x: -0.78 }, leftLowerLeg: { x: 0.25 }, rightUpperLeg: { x: 0.62 }, rightLowerLeg: { x: 0.85 }, leftUpperArm: { x: 0.62, z: -0.14 }, rightUpperArm: { x: -0.68, z: 0.14 }, leftLowerArm: { x: -0.95 }, rightLowerArm: { x: -1.05 } } },
    ],
  },
  sprint: {
    duration: 0.52,
    loop: true,
    frames: [
      { t: 0.0, hipsY: -0.045, bones: { spine: { x: 0.32, y: 0.14 }, chest: { y: 0.1 }, head: { x: -0.24 }, leftUpperLeg: { x: -0.98 }, leftLowerLeg: { x: 0.32 }, rightUpperLeg: { x: 0.78 }, rightLowerLeg: { x: 1.15 }, leftUpperArm: { x: 0.88, z: -0.18 }, rightUpperArm: { x: -0.96, z: 0.18 }, leftLowerArm: { x: -1.2 }, rightLowerArm: { x: -1.25 } } },
      { t: 0.26, hipsY: -0.045, bones: { spine: { x: 0.32, y: -0.14 }, chest: { y: -0.1 }, head: { x: -0.24 }, leftUpperLeg: { x: 0.78 }, leftLowerLeg: { x: 1.15 }, rightUpperLeg: { x: -0.98 }, rightLowerLeg: { x: 0.32 }, leftUpperArm: { x: -0.96, z: -0.18 }, rightUpperArm: { x: 0.88, z: 0.18 }, leftLowerArm: { x: -1.25 }, rightLowerArm: { x: -1.2 } } },
      { t: 0.52, hipsY: -0.045, bones: { spine: { x: 0.32, y: 0.14 }, chest: { y: 0.1 }, head: { x: -0.24 }, leftUpperLeg: { x: -0.98 }, leftLowerLeg: { x: 0.32 }, rightUpperLeg: { x: 0.78 }, rightLowerLeg: { x: 1.15 }, leftUpperArm: { x: 0.88, z: -0.18 }, rightUpperArm: { x: -0.96, z: 0.18 }, leftLowerArm: { x: -1.2 }, rightLowerArm: { x: -1.25 } } },
    ],
  },
  crouch_idle: {
    duration: 2.2,
    loop: true,
    frames: [
      { t: 0, hipsY: -0.28, bones: { spine: { x: 0.34 }, chest: { x: 0.12 }, head: { x: -0.34 }, leftUpperLeg: { x: -0.82 }, leftLowerLeg: { x: 1.18 }, rightUpperLeg: { x: -0.76 }, rightLowerLeg: { x: 1.12 }, leftUpperArm: { x: -0.62, y: 0.25 }, rightUpperArm: { x: -0.72, y: -0.15 }, leftLowerArm: { x: -0.65 }, rightLowerArm: { x: -0.58 } } },
      { t: 1.1, hipsY: -0.26, bones: { spine: { x: 0.31 }, chest: { x: 0.1 }, head: { x: -0.32 }, leftUpperLeg: { x: -0.78 }, leftLowerLeg: { x: 1.14 }, rightUpperLeg: { x: -0.72 }, rightLowerLeg: { x: 1.08 }, leftUpperArm: { x: -0.6, y: 0.25 }, rightUpperArm: { x: -0.7, y: -0.15 }, leftLowerArm: { x: -0.65 }, rightLowerArm: { x: -0.58 } } },
      { t: 2.2, hipsY: -0.28, bones: { spine: { x: 0.34 }, chest: { x: 0.12 }, head: { x: -0.34 }, leftUpperLeg: { x: -0.82 }, leftLowerLeg: { x: 1.18 }, rightUpperLeg: { x: -0.76 }, rightLowerLeg: { x: 1.12 }, leftUpperArm: { x: -0.62, y: 0.25 }, rightUpperArm: { x: -0.72, y: -0.15 }, leftLowerArm: { x: -0.65 }, rightLowerArm: { x: -0.58 } } },
    ],
  },
  crouch_walk: {
    duration: 1.15,
    loop: true,
    frames: [
      { t: 0.0, hipsY: -0.28, bones: { spine: { x: 0.36, y: 0.06 }, head: { x: -0.32 }, leftUpperLeg: { x: -1.0 }, leftLowerLeg: { x: 1.12 }, rightUpperLeg: { x: -0.45 }, rightLowerLeg: { x: 1.2 }, leftUpperArm: { x: -0.55, y: 0.2 }, rightUpperArm: { x: -0.75, y: -0.15 }, leftLowerArm: { x: -0.6 }, rightLowerArm: { x: -0.5 } } },
      { t: 0.57, hipsY: -0.28, bones: { spine: { x: 0.36, y: -0.06 }, head: { x: -0.32 }, leftUpperLeg: { x: -0.45 }, leftLowerLeg: { x: 1.2 }, rightUpperLeg: { x: -1.0 }, rightLowerLeg: { x: 1.12 }, leftUpperArm: { x: -0.62, y: 0.2 }, rightUpperArm: { x: -0.72, y: -0.15 }, leftLowerArm: { x: -0.6 }, rightLowerArm: { x: -0.5 } } },
      { t: 1.15, hipsY: -0.28, bones: { spine: { x: 0.36, y: 0.06 }, head: { x: -0.32 }, leftUpperLeg: { x: -1.0 }, leftLowerLeg: { x: 1.12 }, rightUpperLeg: { x: -0.45 }, rightLowerLeg: { x: 1.2 }, leftUpperArm: { x: -0.55, y: 0.2 }, rightUpperArm: { x: -0.75, y: -0.15 }, leftLowerArm: { x: -0.6 }, rightLowerArm: { x: -0.5 } } },
    ],
  },
  jump: {
    duration: 0.85,
    loop: false,
    frames: [
      { t: 0.0, hipsY: -0.12, bones: { spine: { x: 0.22 }, leftUpperLeg: { x: -0.55 }, leftLowerLeg: { x: 0.72 }, rightUpperLeg: { x: -0.55 }, rightLowerLeg: { x: 0.72 }, leftUpperArm: { x: 0.35 }, rightUpperArm: { x: 0.35 } } },
      { t: 0.28, hipsY: 0.24, bones: { spine: { x: -0.06 }, leftUpperLeg: { x: -0.68 }, leftLowerLeg: { x: 1.05 }, rightUpperLeg: { x: -0.35 }, rightLowerLeg: { x: 0.82 }, leftUpperArm: { x: -1.25, z: -0.35 }, rightUpperArm: { x: -1.15, z: 0.35 }, leftLowerArm: { x: -0.45 }, rightLowerArm: { x: -0.45 } } },
      { t: 0.65, hipsY: 0.08, bones: { spine: { x: 0.1 }, leftUpperLeg: { x: -0.35 }, leftLowerLeg: { x: 0.45 }, rightUpperLeg: { x: -0.18 }, rightLowerLeg: { x: 0.35 }, leftUpperArm: { x: -0.45, z: -0.25 }, rightUpperArm: { x: -0.45, z: 0.25 } } },
      { t: 0.85, hipsY: 0, bones: { spine: { x: 0.05 }, leftUpperLeg: { x: -0.1 }, leftLowerLeg: { x: 0.15 }, rightUpperLeg: { x: -0.1 }, rightLowerLeg: { x: 0.15 } } },
    ],
  },
  aim: {
    duration: 1.8,
    loop: true,
    frames: [
      { t: 0, hipsY: -0.02, bones: { spine: { x: 0.08, y: -0.2 }, chest: { y: -0.1 }, head: { y: 0.28, x: 0.03 }, leftUpperArm: { x: -1.22, y: 0.48 }, leftLowerArm: { x: -0.58 }, rightUpperArm: { x: -1.32, y: -0.12 }, rightLowerArm: { x: -0.25 }, leftUpperLeg: { x: -0.12 }, rightUpperLeg: { x: 0.14 } } },
      { t: 0.9, hipsY: -0.012, bones: { spine: { x: 0.07, y: -0.2 }, chest: { y: -0.1 }, head: { y: 0.28, x: 0.02 }, leftUpperArm: { x: -1.23, y: 0.48 }, leftLowerArm: { x: -0.58 }, rightUpperArm: { x: -1.33, y: -0.12 }, rightLowerArm: { x: -0.25 }, leftUpperLeg: { x: -0.12 }, rightUpperLeg: { x: 0.14 } } },
      { t: 1.8, hipsY: -0.02, bones: { spine: { x: 0.08, y: -0.2 }, chest: { y: -0.1 }, head: { y: 0.28, x: 0.03 }, leftUpperArm: { x: -1.22, y: 0.48 }, leftLowerArm: { x: -0.58 }, rightUpperArm: { x: -1.32, y: -0.12 }, rightLowerArm: { x: -0.25 }, leftUpperLeg: { x: -0.12 }, rightUpperLeg: { x: 0.14 } } },
    ],
  },
  shoot: {
    duration: 0.26,
    loop: false,
    frames: [
      { t: 0, hipsY: -0.02, bones: { spine: { x: 0.08, y: -0.2 }, head: { y: 0.2 }, leftUpperArm: { x: -1.22, y: 0.46 }, rightUpperArm: { x: -1.32, y: -0.1 }, leftLowerArm: { x: -0.55 }, rightLowerArm: { x: -0.25 } } },
      { t: 0.07, hipsY: -0.03, bones: { spine: { x: -0.06, y: -0.24 }, head: { x: -0.06, y: 0.22 }, leftUpperArm: { x: -1.48, y: 0.44 }, rightUpperArm: { x: -1.58, y: -0.08 }, leftLowerArm: { x: -0.62 }, rightLowerArm: { x: -0.42 } } },
      { t: 0.26, hipsY: -0.02, bones: { spine: { x: 0.08, y: -0.2 }, head: { y: 0.2 }, leftUpperArm: { x: -1.22, y: 0.46 }, rightUpperArm: { x: -1.32, y: -0.1 }, leftLowerArm: { x: -0.55 }, rightLowerArm: { x: -0.25 } } },
    ],
  },
  reload: {
    duration: 1.4,
    loop: false,
    frames: [
      { t: 0, hipsY: -0.02, bones: { spine: { x: 0.1 }, leftUpperArm: { x: -1.0, y: 0.35 }, rightUpperArm: { x: -1.05, y: -0.18 }, leftLowerArm: { x: -0.65 }, rightLowerArm: { x: -0.45 } } },
      { t: 0.4, hipsY: -0.03, bones: { spine: { x: 0.16, y: 0.08 }, head: { x: 0.22 }, leftUpperArm: { x: -0.55, y: 0.52 }, leftLowerArm: { x: -0.95 }, rightUpperArm: { x: -0.82, z: -0.22, y: -0.24 }, rightLowerArm: { x: -0.65 } } },
      { t: 0.85, hipsY: -0.025, bones: { spine: { x: 0.14, y: 0.04 }, head: { x: 0.18 }, leftUpperArm: { x: -1.02, y: 0.62 }, leftLowerArm: { x: -1.1 }, rightUpperArm: { x: -0.96, z: -0.16, y: -0.18 }, rightLowerArm: { x: -0.6 } } },
      { t: 1.15, hipsY: -0.02, bones: { spine: { x: 0.1 }, head: { x: 0.08 }, leftUpperArm: { x: -1.18, y: 0.52 }, leftLowerArm: { x: -0.78 }, rightUpperArm: { x: -1.15, y: -0.12 }, rightLowerArm: { x: -0.4 } } },
      { t: 1.4, hipsY: -0.02, bones: { spine: { x: 0.08 }, leftUpperArm: { x: -1.15, y: 0.46 }, rightUpperArm: { x: -1.25, y: -0.12 }, leftLowerArm: { x: -0.55 }, rightLowerArm: { x: -0.28 } } },
    ],
  },
  melee: {
    duration: 0.55,
    loop: false,
    frames: [
      { t: 0.0, hipsY: -0.02, bones: { spine: { x: 0.12, y: 0.35 }, rightUpperArm: { x: -1.4, z: 0.65, y: -0.45 }, rightLowerArm: { x: -0.95 }, leftUpperArm: { x: -0.55, z: -0.25 } } },
      { t: 0.2, hipsY: -0.05, bones: { spine: { x: 0.28, y: -0.48 }, chest: { y: -0.25 }, rightUpperArm: { x: -0.95, z: -0.35, y: 0.55 }, rightLowerArm: { x: -0.18 }, leftUpperArm: { x: 0.35, z: -0.3 }, leftUpperLeg: { x: -0.35 }, rightUpperLeg: { x: 0.25 } } },
      { t: 0.55, hipsY: 0, bones: { spine: { x: 0.04, y: 0 }, rightUpperArm: { x: 0.05, z: 0.14 }, leftUpperArm: { x: 0.05, z: -0.14 }, rightLowerArm: { x: -0.28 }, leftLowerArm: { x: -0.28 } } },
    ],
  },
  throw_grenade: {
    duration: 0.72,
    loop: false,
    frames: [
      { t: 0.0, hipsY: -0.02, bones: { spine: { x: -0.12, y: 0.45 }, leftUpperArm: { x: -0.95, y: 0.25 }, rightUpperArm: { x: -2.25, z: 0.55 }, rightLowerArm: { x: -1.15 } } },
      { t: 0.28, hipsY: -0.04, bones: { spine: { x: 0.28, y: -0.42 }, chest: { y: -0.22 }, leftUpperArm: { x: 0.4, z: -0.3 }, rightUpperArm: { x: -1.3, z: -0.18, y: 0.15 }, rightLowerArm: { x: -0.15 } } },
      { t: 0.72, hipsY: 0, bones: { spine: { x: 0.04, y: 0 }, rightUpperArm: { x: 0.06, z: 0.14 }, leftUpperArm: { x: 0.06, z: -0.14 } } },
    ],
  },
  heal: {
    duration: 1.5,
    loop: false,
    frames: [
      { t: 0.0, hipsY: -0.12, bones: { spine: { x: 0.22 }, head: { x: 0.28 }, leftUpperArm: { x: -0.85, y: 0.58 }, leftLowerArm: { x: -1.2 }, rightUpperArm: { x: -0.92, y: -0.55 }, rightLowerArm: { x: -1.15 } } },
      { t: 0.55, hipsY: -0.16, bones: { spine: { x: 0.26, z: 0.05 }, head: { x: 0.34 }, leftUpperArm: { x: -0.98, y: 0.65 }, leftLowerArm: { x: -1.35 }, rightUpperArm: { x: -0.78, y: -0.48 }, rightLowerArm: { x: -1.0 } } },
      { t: 1.1, hipsY: -0.12, bones: { spine: { x: 0.2 }, head: { x: 0.24 }, leftUpperArm: { x: -0.78, y: 0.52 }, leftLowerArm: { x: -1.08 }, rightUpperArm: { x: -0.96, y: -0.6 }, rightLowerArm: { x: -1.24 } } },
      { t: 1.5, hipsY: 0, bones: { spine: { x: 0.03 }, leftUpperArm: { x: 0.05, z: -0.14 }, rightUpperArm: { x: 0.05, z: 0.14 } } },
    ],
  },
  drive: {
    duration: 1.6,
    loop: true,
    frames: [
      { t: 0.0, hipsY: -0.34, bones: { spine: { x: -0.08 }, head: { x: 0.05 }, leftUpperLeg: { x: -1.48 }, leftLowerLeg: { x: 1.38 }, rightUpperLeg: { x: -1.48 }, rightLowerLeg: { x: 1.38 }, leftUpperArm: { x: -1.05, y: 0.28 }, leftLowerArm: { x: -0.58 }, rightUpperArm: { x: -1.05, y: -0.28 }, rightLowerArm: { x: -0.58 } } },
      { t: 0.8, hipsY: -0.34, bones: { spine: { x: -0.08, y: 0.04 }, head: { x: 0.05, y: 0.05 }, leftUpperLeg: { x: -1.48 }, leftLowerLeg: { x: 1.38 }, rightUpperLeg: { x: -1.48 }, rightLowerLeg: { x: 1.38 }, leftUpperArm: { x: -1.12, y: 0.34 }, leftLowerArm: { x: -0.55 }, rightUpperArm: { x: -0.98, y: -0.22 }, rightLowerArm: { x: -0.62 } } },
      { t: 1.6, hipsY: -0.34, bones: { spine: { x: -0.08 }, head: { x: 0.05 }, leftUpperLeg: { x: -1.48 }, leftLowerLeg: { x: 1.38 }, rightUpperLeg: { x: -1.48 }, rightLowerLeg: { x: 1.38 }, leftUpperArm: { x: -1.05, y: 0.28 }, leftLowerArm: { x: -0.58 }, rightUpperArm: { x: -1.05, y: -0.28 }, rightLowerArm: { x: -0.58 } } },
    ],
  },
  interact: {
    duration: 0.85,
    loop: false,
    frames: [
      { t: 0.0, hipsY: 0, bones: { spine: { x: 0.05 }, rightUpperArm: { x: 0, z: 0.14 } } },
      { t: 0.38, hipsY: -0.1, bones: { spine: { x: 0.34, y: -0.12 }, head: { x: 0.2 }, rightUpperArm: { x: -1.35, y: -0.1 }, rightLowerArm: { x: -0.22 }, leftUpperArm: { x: -0.65, y: 0.2 }, leftUpperLeg: { x: -0.32 }, leftLowerLeg: { x: 0.45 }, rightUpperLeg: { x: -0.24 }, rightLowerLeg: { x: 0.35 } } },
      { t: 0.85, hipsY: 0, bones: { spine: { x: 0.03 }, rightUpperArm: { x: 0.06, z: 0.14 }, leftUpperArm: { x: 0.06, z: -0.14 } } },
    ],
  },
  death: {
    duration: 0.9,
    loop: false,
    frames: [
      { t: 0.0, hipsY: 0, bones: { spine: { x: 0.0 } } },
      { t: 0.28, hipsY: -0.14, bones: { spine: { x: -0.45, z: 0.15 }, head: { x: -0.35 }, leftUpperArm: { x: -0.8, z: -0.55 }, rightUpperArm: { x: -0.7, z: 0.55 }, leftUpperLeg: { x: -0.3 }, leftLowerLeg: { x: 0.5 } } },
      { t: 0.9, hipsY: -0.78, bones: { hips: { x: -1.48, z: 0.12 }, spine: { x: -0.12 }, head: { x: 0.18, y: 0.35 }, leftUpperArm: { x: -0.25, z: -0.95 }, rightUpperArm: { x: 0.15, z: 0.85 }, leftUpperLeg: { x: 0.12 }, leftLowerLeg: { x: 0.22 }, rightUpperLeg: { x: -0.08 }, rightLowerLeg: { x: 0.12 } } },
    ],
  },
};

const _qDelta = new THREE.Quaternion();
const _qFinal = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');

/**
 * Generates rest-pose-relative AnimationClips for all 16 actions mapped onto
 * ANY humanoid skeleton (Mixamo, Unity, Unreal, Blender, VRM, RPM, Quaternius).
 */
export function buildSharedActionClipsForProfile(
  profile: SkeletonRetargetProfile,
  options: { targetHeight?: number } = {}
): Partial<Record<ActionState, THREE.AnimationClip>> {
  if (!profile.isRetargetable) return {};
  const result: Partial<Record<ActionState, THREE.AnimationClip>> = {};
  const hipsRest = profile.restPos.hips ?? new THREE.Vector3(0, 1, 0);
  // Scale hip vertical displacement safely for cm/mm/m skeletons
  const hipUnitScale = Math.abs(hipsRest.y) > 0.05 ? Math.min(180, Math.abs(hipsRest.y) / (options.targetHeight ? options.targetHeight * 0.54 : 0.95)) : 1;

  for (const action of Object.keys(SHARED_ACTION_SPECS) as ActionState[]) {
    const spec = SHARED_ACTION_SPECS[action];
    const tracks: THREE.KeyframeTrack[] = [];

    // Collect every bone animated in this action
    const animatedBones = new Set<CanonicalBone>();
    for (const f of spec.frames) {
      for (const b of Object.keys(f.bones) as CanonicalBone[]) {
        animatedBones.add(b);
      }
    }

    const times = spec.frames.map((f) => f.t);

    // Optional vertical hip bob/crouch/sit/fall track
    const hipsObj = profile.boneMap.hips;
    if (hipsObj && spec.frames.some((f) => typeof f.hipsY === 'number')) {
      const vals: number[] = [];
      for (const f of spec.frames) {
        vals.push(hipsRest.x, hipsRest.y + (f.hipsY ?? 0) * hipUnitScale, hipsRest.z);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${hipsObj.name}.position`, times, vals));
    }

    for (const canon of animatedBones) {
      const boneObj = profile.boneMap[canon];
      const baseQ = profile.restQuat[canon];
      if (!boneObj || !baseQ) continue;

      const vals: number[] = [];
      for (const f of spec.frames) {
        const rot = f.bones[canon];
        _euler.set(rot?.x ?? 0, rot?.y ?? 0, rot?.z ?? 0, 'XYZ');
        _qDelta.setFromEuler(_euler);
        _qFinal.copy(baseQ).multiply(_qDelta);
        vals.push(_qFinal.x, _qFinal.y, _qFinal.z, _qFinal.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${boneObj.name}.quaternion`, times, vals));
    }

    if (tracks.length > 0) {
      result[action] = new THREE.AnimationClip(`retarget_${action}`, spec.duration, tracks);
    }
  }

  return result;
}

export function isLoopingAction(action: ActionState): boolean {
  return SHARED_ACTION_SPECS[action]?.loop ?? true;
}

/**
 * Full unified animation controller that combines:
 *  1) Uploaded model's own embedded clips
 *  2) Optional Shared Animation Pack clips (retargeted onto this character!)
 *  3) Built-in 16-action shared procedural humanoid retargeting clips
 */
export interface RetargetedAnimationBundle {
  profile: SkeletonRetargetProfile;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<ActionState, THREE.AnimationAction>>;
  sourceByAction: Partial<Record<ActionState, 'embedded' | 'shared_pack' | 'retargeted'>>;
  currentAction: ActionState | null;
}

export function createRetargetedAnimationController(
  targetRoot: THREE.Object3D,
  embeddedClips: THREE.AnimationClip[],
  sharedPackClips: THREE.AnimationClip[],
  settings: AnimationSettings
): RetargetedAnimationBundle {
  const profile = mapSkeletonBones(targetRoot);
  const resolvedClips: Partial<Record<ActionState, THREE.AnimationClip>> = {};
  const sourceByAction: Partial<Record<ActionState, 'embedded' | 'shared_pack' | 'retargeted'>> = {};

  // 1) Shared procedural 16-action retargeting base (covers ANY rigged humanoid automatically!)
  if (settings.enableRetargeting && profile.isRetargetable) {
    const baseClips = buildSharedActionClipsForProfile(profile);
    for (const [k, clip] of Object.entries(baseClips) as Array<[ActionState, THREE.AnimationClip]>) {
      resolvedClips[k] = clip;
      sourceByAction[k] = 'retargeted';
    }
  }

  // 2) Shared uploaded Animation Pack (retargeted from one pack onto ANY character!)
  if (settings.enableRetargeting && profile.isRetargetable && sharedPackClips.length > 0) {
    for (const rawClip of sharedPackClips) {
      const slot = classifyActionFromClipName(rawClip.name);
      if (!slot) continue;
      const retargeted = retargetExternalClipToTarget(rawClip, profile, {
        stripRootMotion: settings.stripRootMotion,
        targetName: `pack_${slot}`,
      });
      if (retargeted) {
        resolvedClips[slot] = retargeted;
        sourceByAction[slot] = 'shared_pack';
      }
    }
  }

  // 3) Embedded clips from the uploaded character itself
  if (embeddedClips.length > 0 && (settings.preferUploadedClips || !settings.enableRetargeting)) {
    for (const clip of embeddedClips) {
      const slot = classifyActionFromClipName(clip.name);
      if (slot) {
        resolvedClips[slot] = clip;
        sourceByAction[slot] = 'embedded';
      }
    }
    if (!resolvedClips.idle && embeddedClips[0]) {
      resolvedClips.idle = embeddedClips[0];
      sourceByAction.idle = 'embedded';
    }
  }

  const clipEntries = Object.entries(resolvedClips) as Array<[ActionState, THREE.AnimationClip]>;
  if (clipEntries.length === 0) {
    return { profile, mixer: null, actions: {}, sourceByAction, currentAction: null };
  }

  const mixer = new THREE.AnimationMixer(targetRoot);
  const actions: Partial<Record<ActionState, THREE.AnimationAction>> = {};
  for (const [slot, clip] of clipEntries) {
    const act = mixer.clipAction(clip);
    const loop = isLoopingAction(slot);
    act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    act.clampWhenFinished = !loop && slot === 'death';
    actions[slot] = act;
  }

  if (actions.idle) {
    actions.idle.play();
  }

  return {
    profile,
    mixer,
    actions,
    sourceByAction,
    currentAction: actions.idle ? 'idle' : null,
  };
}

/**
 * Transitions the retargeted animation controller cleanly to any ActionState.
 */
export function setRetargetedAction(
  bundle: RetargetedAnimationBundle,
  desired: ActionState,
  options: { blendSec?: number; timeScale?: number; restart?: boolean } = {}
): void {
  if (!bundle.mixer) return;
  const fallback: ActionState =
    bundle.actions[desired]
      ? desired
      : desired === 'sprint' && bundle.actions.run
      ? 'run'
      : desired === 'crouch_walk' && bundle.actions.walk
      ? 'walk'
      : desired === 'shoot' && bundle.actions.aim
      ? 'aim'
      : desired === 'walk' && bundle.actions.run
      ? 'run'
      : desired === 'run' && bundle.actions.walk
      ? 'walk'
      : bundle.actions.idle
      ? 'idle'
      : (Object.keys(bundle.actions)[0] as ActionState);

  const nextAct = bundle.actions[fallback];
  if (!nextAct) return;

  if (typeof options.timeScale === 'number') {
    nextAct.timeScale = options.timeScale;
  }

  if (bundle.currentAction === fallback && !options.restart) {
    return;
  }

  const blend = options.blendSec ?? 0.16;
  const prevAct = bundle.currentAction ? bundle.actions[bundle.currentAction] : undefined;
  if (prevAct && prevAct !== nextAct) {
    prevAct.fadeOut(blend);
  }
  nextAct.reset().fadeIn(blend).play();
  bundle.currentAction = fallback;
}
