/**
 * Modular Three.js WebGL2 3D Chess Stage for Chess Edit Studio.
 * Supports procedural Staunton meshes, 64 individual tiles with boardDissolve into
 * a 600-star cosmic void, per-move color washes, overhead spotlight cone,
 * 3D threat lasers, dynamic camera keyframes, and physical king/piece topple.
 */

import * as THREE from 'three';
import { BOARD_THEMES } from './hud_overlays.mjs';
import { EASINGS } from './camera25d.mjs';

const PIECE_WHITE_MAT_PROPS = { color: 0xf4efe4, roughness: 0.24, metalness: 0.08, emissive: 0x16140f };
const PIECE_BLACK_MAT_PROPS = { color: 0x262c3a, roughness: 0.22, metalness: 0.24, emissive: 0x0b0f18 };

function buildStauntonGeometries() {
  const mkLathe = (pts, segs = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);

  const pawnGeo = mkLathe([
    [0, 0], [0.33, 0], [0.34, 0.08], [0.27, 0.14], [0.22, 0.22],
    [0.14, 0.56], [0.19, 0.60], [0.12, 0.65], [0.18, 0.80],
    [0.15, 0.92], [0.06, 0.98], [0, 1.0],
  ]);

  const rookGeo = mkLathe([
    [0, 0], [0.36, 0], [0.37, 0.09], [0.29, 0.16], [0.25, 0.26],
    [0.21, 0.84], [0.28, 0.92], [0.29, 1.12], [0.22, 1.12],
    [0.22, 1.04], [0, 1.04],
  ]);

  const bishopGeo = mkLathe([
    [0, 0], [0.35, 0], [0.36, 0.09], [0.28, 0.16], [0.22, 0.24],
    [0.14, 0.72], [0.21, 0.77], [0.13, 0.83], [0.21, 1.04],
    [0.15, 1.24], [0.06, 1.32], [0.07, 1.38], [0, 1.41],
  ]);

  const queenGeo = mkLathe([
    [0, 0], [0.38, 0], [0.39, 0.10], [0.31, 0.18], [0.24, 0.28],
    [0.16, 0.92], [0.24, 0.98], [0.16, 1.04], [0.27, 1.32],
    [0.19, 1.38], [0.12, 1.50], [0.06, 1.56], [0, 1.59],
  ]);

  const kingGeo = mkLathe([
    [0, 0], [0.40, 0], [0.41, 0.11], [0.32, 0.20], [0.25, 0.30],
    [0.17, 1.02], [0.25, 1.08], [0.17, 1.14], [0.28, 1.44],
    [0.24, 1.52], [0.10, 1.56], [0, 1.56],
  ]);

  const knightBaseGeo = mkLathe([
    [0, 0], [0.36, 0], [0.37, 0.09], [0.28, 0.17], [0.24, 0.26], [0.18, 0.32], [0, 0.32],
  ]);

  const merlonGeo = new THREE.BoxGeometry(0.11, 0.11, 0.09);
  const beadGeo = new THREE.SphereGeometry(0.045, 10, 10);
  const crossVGeo = new THREE.BoxGeometry(0.09, 0.30, 0.09);
  const crossHGeo = new THREE.BoxGeometry(0.24, 0.09, 0.09);
  const knightChestGeo = new THREE.CylinderGeometry(0.15, 0.23, 0.56, 16);
  const knightHeadGeo = new THREE.BoxGeometry(0.21, 0.24, 0.42);
  const knightManeGeo = new THREE.BoxGeometry(0.10, 0.42, 0.16);
  const knightEarGeo = new THREE.ConeGeometry(0.045, 0.15, 6);
  const hlPlaneGeo = new THREE.PlaneGeometry(0.95, 0.95);

  return {
    pawnGeo, rookGeo, bishopGeo, queenGeo, kingGeo, knightBaseGeo,
    merlonGeo, beadGeo, crossVGeo, crossHGeo,
    knightChestGeo, knightHeadGeo, knightManeGeo, knightEarGeo, hlPlaneGeo,
  };
}

function createPieceMesh(type, color, geos, whiteMat, blackMat) {
  const mat = color === 'w' ? whiteMat : blackMat;
  const group = new THREE.Group();

  if (type === 'p') {
    const m = new THREE.Mesh(geos.pawnGeo, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  } else if (type === 'r') {
    const m = new THREE.Mesh(geos.rookGeo, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const merlon = new THREE.Mesh(geos.merlonGeo, mat);
      merlon.position.set(Math.cos(a) * 0.24, 1.15, Math.sin(a) * 0.24);
      merlon.rotation.y = -a;
      merlon.castShadow = true;
      group.add(merlon);
    }
  } else if (type === 'b') {
    const m = new THREE.Mesh(geos.bishopGeo, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  } else if (type === 'q') {
    const m = new THREE.Mesh(geos.queenGeo, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bead = new THREE.Mesh(geos.beadGeo, mat);
      bead.position.set(Math.cos(a) * 0.24, 1.36, Math.sin(a) * 0.24);
      group.add(bead);
    }
  } else if (type === 'k') {
    const m = new THREE.Mesh(geos.kingGeo, mat);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    const crossV = new THREE.Mesh(geos.crossVGeo, mat);
    crossV.position.set(0, 1.69, 0);
    crossV.castShadow = true;
    const crossH = new THREE.Mesh(geos.crossHGeo, mat);
    crossH.position.set(0, 1.72, 0);
    crossH.castShadow = true;
    group.add(crossV, crossH);
  } else if (type === 'n') {
    const base = new THREE.Mesh(geos.knightBaseGeo, mat);
    base.castShadow = true; base.receiveShadow = true;
    group.add(base);
    const chest = new THREE.Mesh(geos.knightChestGeo, mat);
    chest.position.set(0, 0.54, -0.02);
    chest.rotation.x = 0.22;
    chest.castShadow = true;
    const head = new THREE.Mesh(geos.knightHeadGeo, mat);
    head.position.set(0, 0.90, 0.12);
    head.rotation.x = 0.36;
    head.castShadow = true;
    const mane = new THREE.Mesh(geos.knightManeGeo, mat);
    mane.position.set(0, 0.72, -0.14);
    mane.rotation.x = 0.15;
    const earL = new THREE.Mesh(geos.knightEarGeo, mat);
    earL.position.set(-0.07, 1.07, -0.02);
    const earR = new THREE.Mesh(geos.knightEarGeo, mat);
    earR.position.set(0.07, 1.07, -0.02);
    group.add(chest, head, mane, earL, earR);
    if (color === 'w') group.rotation.y = Math.PI;
  }

  return group;
}

export function sqToWorldXZ(sq, flipped = false) {
  const f = sq.charCodeAt(0) - 97; // 0..7
  const r = parseInt(sq[1], 10) - 1; // 0..7
  const fx = flipped ? 7 - f : f;
  const fz = flipped ? r : 7 - r;
  return { x: fx - 3.5, z: fz - 3.5 };
}

function sampleCam3D(kfs, t) {
  const def = { radius: 11.2, azimuthDeg: 18, elevationDeg: 48, focusFile: 3.5, focusRank: 3.5, fov: 38 };
  if (!Array.isArray(kfs) || kfs.length === 0) return def;
  const sorted = [...kfs].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return { ...def, ...sorted[0] };
  if (t >= sorted[sorted.length - 1].t) return { ...def, ...sorted[sorted.length - 1] };

  let k0 = sorted[0], k1 = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].t && t <= sorted[i + 1].t) { k0 = sorted[i]; k1 = sorted[i + 1]; break; }
  }
  const dt = Math.max(1e-5, k1.t - k0.t);
  const u = Math.max(0, Math.min(1, (t - k0.t) / dt));
  const e = (EASINGS[k1.ease || 'cubicInOut'] || EASINGS.cubicInOut)(u);
  const a = { ...def, ...k0 };
  const b = { ...def, ...k1 };
  const lerp = (x, y) => x + (y - x) * e;
  return {
    radius: lerp(a.radius, b.radius),
    azimuthDeg: lerp(a.azimuthDeg, b.azimuthDeg),
    elevationDeg: lerp(a.elevationDeg, b.elevationDeg),
    focusFile: lerp(a.focusFile, b.focusFile),
    focusRank: lerp(a.focusRank, b.focusRank),
    fov: lerp(a.fov, b.fov),
  };
}

export class Scene3DStage {
  constructor(canvas, width = 1080, height = 1920) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 120);

    // Starfield
    const starCount = 850;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 13 + ((Math.sin(i * 17.3) * 0.5 + 0.5) * 24);
      const theta = i * 2.39996;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / starCount));
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe6f6ff, size: 0.25, transparent: true, opacity: 0.96 })
    );
    this.scene.add(this.stars);

    // Lights
    this.ambientLight = new THREE.AmbientLight(0xc2d4f0, 0.65);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    this.keyLight.position.set(6.5, 12.5, 7.0);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(512, 512);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 30;
    this.keyLight.shadow.camera.left = -6;
    this.keyLight.shadow.camera.right = 6;
    this.keyLight.shadow.camera.top = 6;
    this.keyLight.shadow.camera.bottom = -6;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x4de0ff, 0.95);
    this.rimLight.position.set(-7, 6, -8);
    this.scene.add(this.rimLight);

    this.spotLight = new THREE.SpotLight(0xffffff, 4.5, 22, Math.PI / 5.5, 0.45, 1.0);
    this.spotLight.position.set(0, 7.5, 0);
    this.spotLight.castShadow = false;
    this.scene.add(this.spotLight);
    this.scene.add(this.spotLight.target);

    // Overhead volumetric spotlight cone
    this.spotCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 2.1, 7.4, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xdcf4ff,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.spotCone.position.set(0, 3.7, 0);
    this.scene.add(this.spotCone);

    // 64 Board Tiles + Frame
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);
    this.tiles = {};
    const tileGeo = new THREE.BoxGeometry(0.985, 0.14, 0.985);
    for (let f = 0; f < 8; f++) {
      for (let r = 0; r < 8; r++) {
        const sq = String.fromCharCode(97 + f) + String(r + 1);
        const isLight = (f + r) % 2 === 1;
        const mat = new THREE.MeshStandardMaterial({
          color: isLight ? 0x687385 : 0x262d3b,
          roughness: 0.48,
          metalness: 0.12,
          transparent: true,
          opacity: 1.0,
        });
        const tile = new THREE.Mesh(tileGeo, mat);
        tile.position.set(f - 3.5, -0.07, 7 - r - 3.5);
        tile.receiveShadow = true;
        this.boardGroup.add(tile);
        this.tiles[sq] = { mesh: tile, mat, isLight, distFromCenter: Math.hypot(f - 3.5, r - 3.5) };
      }
    }

    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x0f141d, roughness: 0.55, metalness: 0.25, transparent: true, opacity: 1.0,
    });
    this.boardFrame = new THREE.Mesh(new THREE.BoxGeometry(8.46, 0.12, 8.46), this.frameMat);
    this.boardFrame.position.set(0, -0.15, 0);
    this.boardFrame.receiveShadow = true;
    this.boardGroup.add(this.boardFrame);

    // Piece group & geometries (pooled)
    this.geos = buildStauntonGeometries();
    this.whiteMat = new THREE.MeshStandardMaterial(PIECE_WHITE_MAT_PROPS);
    this.blackMat = new THREE.MeshStandardMaterial(PIECE_BLACK_MAT_PROPS);
    this.pieceGroup = new THREE.Group();
    this.scene.add(this.pieceGroup);
    this.piecePool = new Map();

    // Threat / laser beam cylinder & pooled square glows
    this.hlGroup = new THREE.Group();
    this.scene.add(this.hlGroup);
    this.hlPool = [];
    this.beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 1, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2e3b, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
    );
    this.beamMesh.visible = false;
    this.scene.add(this.beamMesh);
  }

  _acquirePieceMesh(key, type, color, cursorMap) {
    let list = this.piecePool.get(key);
    if (!list) {
      list = [];
      this.piecePool.set(key, list);
    }
    const idx = cursorMap[key] || 0;
    cursorMap[key] = idx + 1;
    let mesh = list[idx];
    if (!mesh) {
      mesh = createPieceMesh(type, color, this.geos, this.whiteMat, this.blackMat);
      list.push(mesh);
      this.pieceGroup.add(mesh);
    }
    mesh.visible = true;
    mesh.rotation.set(0, type === 'n' && color === 'w' ? Math.PI : 0, 0);
    mesh.scale.setScalar(1);
    return mesh;
  }

  _acquireHighlightPlane(idx) {
    let plane = this.hlPool[idx];
    if (!plane) {
      plane = new THREE.Mesh(
        this.geos.hlPlaneGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff2e3b,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      plane.rotation.x = -Math.PI / 2;
      this.hlPool.push(plane);
      this.hlGroup.add(plane);
    }
    plane.visible = true;
    return plane;
  }

  renderState({
    t = 0,
    theme = 'space_charcoal',
    boardWash = null,
    boardDissolve = 0,
    flipped = false,
    pieces = [],
    highlights = [],
    threatBeam = null,
    spotlightSq = null,
    spotlightVisible = false,
    camera3d = [],
    background = null,
  }) {
    const pal = BOARD_THEMES[theme] || BOARD_THEMES.space_charcoal;
    this.scene.background = background ? new THREE.Color(background) : new THREE.Color(0x04060a);

    // Rotate starfield subtly
    this.stars.rotation.y = t * 0.035;
    this.stars.rotation.x = Math.sin(t * 0.15) * 0.04;

    // Theme & dissolve per tile
    const baseLight = new THREE.Color(pal.light);
    const baseDark = new THREE.Color(pal.dark);
    const washColor = boardWash ? new THREE.Color(boardWash.color || pal.glow) : null;
    const washAmt = boardWash ? Math.max(0, Math.min(1, boardWash.amount ?? 0.35)) : 0;

    for (const sq of Object.keys(this.tiles)) {
      const item = this.tiles[sq];
      const f = sq.charCodeAt(0) - 97;
      const r = parseInt(sq[1], 10) - 1;
      const fx = flipped ? 7 - f : f;
      const fz = flipped ? r : 7 - r;

      const c = (item.isLight ? baseLight : baseDark).clone();
      if (washColor) c.lerp(washColor, washAmt);
      item.mat.color.copy(c);

      // Staggered dissolve from outer edges inward into cosmic space
      const edgeNorm = Math.max(0, Math.min(1, (5.0 - item.distFromCenter) / 5.0));
      const localFade = Math.max(0, Math.min(1, (boardDissolve * 1.85 - (1 - edgeNorm) * 0.40)));
      const alpha = Math.max(0, 1 - localFade);
      item.mesh.visible = alpha > 0.04;
      item.mat.opacity = alpha;
      item.mesh.position.set(fx - 3.5, -0.07 - localFade * 0.95, fz - 3.5);
    }

    const frameAlpha = Math.max(0, 1 - boardDissolve * 2.2);
    this.boardFrame.visible = frameAlpha > 0.02;
    this.frameMat.opacity = frameAlpha;

    // Hide all pooled piece meshes, then reactivate needed ones
    for (const list of this.piecePool.values()) {
      for (const m of list) m.visible = false;
    }
    const cursorMap = {};
    for (const p of pieces) {
      const key = `${p.color}${p.type}`;
      const mesh = this._acquirePieceMesh(key, p.type, p.color, cursorMap);
      let wx, wz, wy = 0;
      if (p.fromSq && p.toSq && p.moveProgress !== undefined && p.moveProgress < 1) {
        const a = sqToWorldXZ(p.fromSq, flipped);
        const b = sqToWorldXZ(p.toSq, flipped);
        const u = EASINGS.cubicInOut(Math.max(0, Math.min(1, p.moveProgress)));
        wx = a.x + (b.x - a.x) * u;
        wz = a.z + (b.z - a.z) * u;
        wy = p.type === 'n' ? Math.sin(u * Math.PI) * 1.05 : Math.sin(u * Math.PI) * 0.16;
      } else {
        const xz = sqToWorldXZ(p.sq, flipped);
        wx = xz.x;
        wz = xz.z;
      }
      mesh.position.set(wx, wy, wz);
      if (p.toppleProgress && p.toppleProgress > 0) {
        const tp = EASINGS.cubicOut(Math.min(1, p.toppleProgress));
        mesh.rotation.z = -(Math.PI * 0.46) * tp;
        mesh.position.y += 0.28 * tp;
        mesh.position.x += (p.toppleDir ?? 0.35) * tp;
      }
      if (p.scale && p.scale !== 1) {
        mesh.scale.setScalar(p.scale);
      }
    }

    // Pooled square highlight planes
    for (let i = 0; i < this.hlPool.length; i++) this.hlPool[i].visible = false;
    for (let i = 0; i < highlights.length; i++) {
      const hl = highlights[i];
      const { x, z } = sqToWorldXZ(hl.sq, flipped);
      const plane = this._acquireHighlightPlane(i);
      plane.material.color.set(hl.color || '#FF2E3B');
      plane.material.opacity = hl.opacity ?? 0.65;
      plane.position.set(x, 0.012, z);
    }

    // 3D Threat Laser Beam
    if (threatBeam && threatBeam.fromSq && threatBeam.toSq) {
      const a = sqToWorldXZ(threatBeam.fromSq, flipped);
      const b = sqToWorldXZ(threatBeam.toSq, flipped);
      const p1 = new THREE.Vector3(a.x, threatBeam.fromY ?? 1.25, a.z);
      const p2 = new THREE.Vector3(b.x, threatBeam.toY ?? 0.75, b.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      this.beamMesh.visible = true;
      this.beamMesh.material.color.set(threatBeam.color || '#FF2E3B');
      this.beamMesh.material.opacity = threatBeam.opacity ?? 0.92;
      this.beamMesh.position.copy(mid);
      this.beamMesh.scale.set(threatBeam.thickness ?? 1.0, len, threatBeam.thickness ?? 1.0);
      this.beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    } else {
      this.beamMesh.visible = false;
    }

    // Spotlight cone
    if (spotlightVisible && spotlightSq) {
      const { x, z } = sqToWorldXZ(spotlightSq, flipped);
      this.spotLight.visible = true;
      this.spotLight.position.set(x, 7.6, z);
      this.spotLight.target.position.set(x, 0, z);
      this.spotCone.visible = true;
      this.spotCone.position.set(x, 3.7, z);
    } else {
      this.spotLight.visible = false;
      this.spotCone.visible = false;
    }

    // Dynamic 3D Camera
    const cam = sampleCam3D(camera3d, t);
    const tgtX = (flipped ? 7 - cam.focusFile : cam.focusFile) - 3.5;
    const tgtZ = (flipped ? cam.focusRank : 7 - cam.focusRank) - 3.5;
    const az = (cam.azimuthDeg * Math.PI) / 180;
    const el = (cam.elevationDeg * Math.PI) / 180;
    this.camera.fov = cam.fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      tgtX + cam.radius * Math.cos(el) * Math.sin(az),
      Math.max(0.6, cam.radius * Math.sin(el)),
      tgtZ + cam.radius * Math.cos(el) * Math.cos(az)
    );
    this.camera.lookAt(tgtX, 0.45, tgtZ);

    this.renderer.render(this.scene, this.camera);
  }
}
