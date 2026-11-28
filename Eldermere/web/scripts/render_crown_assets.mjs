#!/usr/bin/env node
/**
 * Procedural 3D Low-Poly Tabletop Star-Crown Asset Renderer (v2 Polished)
 *
 * Matches Eldermere/ART_STYLE_GUIDE.md ("Sunlit Low-Poly Tabletop Diorama Miniature")
 * and the opening sizzle crown + redesigned WebP realm warriors:
 *   - Sharp tapered spire tips (zero chunky cream bar edges)
 *   - 5 front-readable protruding pyramidal diamonds centered at [-52°, -28°, 0°, +28°, +52°]:
 *       Slot 0 (Far-Left, Humans):     Royal Sapphire Blue
 *       Slot 1 (Inner-Left, Elves):    Emerald Green
 *       Center Keystone (Biggest):     PURE LUMINOUS WHITE (non-tribe Starlight)
 *       Slot 2 (Inner-Right, Dwarves): Vivid Forge Amber-Orange
 *       Slot 3 (Far-Right, Orcs):      Molten Crimson Red
 *   - Warm honey-bronze shadow gradient on right flank + inner bowl (never washed out)
 *   - Square 1:1 framed standalone shards (zero aspect squash or clipping)
 *
 * Outputs pixel-aligned transparent 512x384 modular WebP layers + 384x384 shards into:
 *   Eldermere/web/public/assets/crown/
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, '..');
const THREE_BUILD_DIR = path.join(WEB_ROOT, 'node_modules', 'three', 'build');
const OUT_CROWN_DIR = path.join(WEB_ROOT, 'public', 'assets', 'crown');

const SCRATCH_QA_DIR =
  '/Users/taylorlehman/.gemini/antigravity/brain/fcdb90ae-0baa-4f1e-8029-9c8856f8d427/scratch/crown-qa';
const SIZZLE_REF_OUT =
  '/Users/taylorlehman/.gemini/antigravity/brain/fcdb90ae-0baa-4f1e-8029-9c8856f8d427/scratch/sizzle-edit/crown_ref_white_center.png';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const CWEBP_PATH = '/opt/homebrew/bin/cwebp';

fs.mkdirSync(OUT_CROWN_DIR, { recursive: true });
fs.mkdirSync(SCRATCH_QA_DIR, { recursive: true });
fs.mkdirSync(path.dirname(SIZZLE_REF_OUT), { recursive: true });

const RENDER_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
  </style>
</head>
<body>
<script type="module">
import * as THREE from '/three/three.module.js';

const W_CROWN = 1024;
const H_CROWN = 768;
const S_SHARD = 768;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setSize(W_CROWN, H_CROWN, false);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(28, W_CROWN / H_CROWN, 0.1, 40);

// Warm Tabletop Studio Lighting calibrated for Eldermere rich sunlit left -> honey-bronze right
const hemi = new THREE.HemisphereLight(0xfff5d6, 0x9c5e14, 1.05);
scene.add(hemi);

const keySun = new THREE.DirectionalLight(0xfff8de, 2.55);
keySun.position.set(-4.6, 5.6, 3.2);
keySun.castShadow = true;
keySun.shadow.mapSize.set(1024, 1024);
keySun.shadow.camera.near = 1;
keySun.shadow.camera.far = 16;
keySun.shadow.camera.left = -2.2;
keySun.shadow.camera.right = 2.2;
keySun.shadow.camera.top = 2.2;
keySun.shadow.camera.bottom = -2.2;
keySun.shadow.bias = -0.0005;
scene.add(keySun);

const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.62);
rimLight.position.set(3.8, 2.4, -3.4);
scene.add(rimLight);

const frontFill = new THREE.DirectionalLight(0xffdca0, 0.34);
frontFill.position.set(0.8, 0.4, 4.4);
scene.add(frontFill);

function makeWarmEnvTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#FFF5D6');
  grad.addColorStop(0.45, '#FAD97A');
  grad.addColorStop(0.55, '#D49228');
  grad.addColorStop(1.0, '#7F490D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const sun = ctx.createRadialGradient(72, 34, 2, 72, 34, 46);
  sun.addColorStop(0, '#FFFFFF');
  sun.addColorStop(0.35, 'rgba(255,250,224,0.85)');
  sun.addColorStop(1, 'rgba(255,246,200,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
scene.environment = makeWarmEnvTexture();

// ----------------------------------------------------------------------------
// Materials & Palette
// ----------------------------------------------------------------------------
const goldMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.42,
  metalness: 0.14,
  envMapIntensity: 0.78,
  emissive: new THREE.Color(0x2a1602),
  emissiveIntensity: 0.35,
});

const stoneMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.80,
  metalness: 0.04,
  envMapIntensity: 0.32,
  emissive: new THREE.Color(0x0b1220),
  emissiveIntensity: 0.32,
});

const gemMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.16,
  metalness: 0.08,
  envMapIntensity: 1.0,
  emissive: new THREE.Color(0x111111),
  emissiveIntensity: 0.30,
});

const whiteKeystoneMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.12,
  metalness: 0.04,
  envMapIntensity: 0.85,
  emissive: new THREE.Color(0xffffff),
  emissiveIntensity: 0.48,
});

const dormantKeystoneMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 0.50,
  metalness: 0.03,
  envMapIntensity: 0.42,
  emissive: new THREE.Color(0xdbe4ef),
  emissiveIntensity: 0.24,
});

const C = (hex) => new THREE.Color(hex);

const GOLD_PAL = {
  outerBand: C(0xf2bc2e),
  spire: C(0xf7c942),
  rimTop: C(0xffe97d),
  collarBand: C(0xe5a81c),
  collarLip: C(0xc58110),
  innerWall: C(0xa36410),
  cutFace: C(0xb87412),
  bezelOuter: C(0xd48e16),
  bezelRim: C(0xf6c63d),
};

const STONE_PAL = {
  outerBand: C(0x61738f),
  spire: C(0x6d809d),
  rimTop: C(0x8899b4),
  collarBand: C(0x52637d),
  collarLip: C(0x3b485e),
  innerWall: C(0x344055),
  cutFace: C(0x283244),
  socketRecess: C(0x182130),
  bezelOuter: C(0x47566e),
  bezelRim: C(0x71839e),
};

// Pyramidal 4-facet gem palettes [topLeft, topRight, bottomLeft, bottomRight]
const GEM_FACETS = {
  0: [C(0x93c5fd), C(0x3b82f6), C(0x2563eb), C(0x1e3a8a)], // Humans Sapphire Blue
  1: [C(0xa7f3d0), C(0x10b981), C(0x059669), C(0x065f46)], // Elves Emerald Green
  2: [C(0xfde68a), C(0xfb923c), C(0xea580c), C(0x9a3412)], // Dwarves Vivid Forge Amber-Orange
  3: [C(0xfca5a5), C(0xef4444), C(0xdc2626), C(0x881313)], // Orcs Molten Crimson Red
  whiteIgnited: [C(0xffffff), C(0xfafcff), C(0xf1f5f9), C(0xe2e8f0)],
  whiteDormant: [C(0xf8fafc), C(0xe2e8f0), C(0xcbd5e1), C(0xaec0d4)],
};

function buildColoredTriangles() {
  const pos = [];
  const col = [];
  function pushTri(a, b, c, color) {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    col.push(color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b);
  }
  function pushQuad(a, b, c, d, color) {
    pushTri(a, b, c, color);
    pushTri(a, c, d, color);
  }
  function toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  return { pushTri, pushQuad, toGeometry };
}

function cylPt(deg, r, y) {
  const th = (deg * Math.PI) / 180;
  return [Math.sin(th) * r, y, Math.cos(th) * r];
}

/**
 * Generates curved solid annular crown wall + tapering chisel-tipped spires.
 * Notice how spire peaks taper their radial thickness so tips are razor-crisp points
 * like the sizzle crown (never thick pale square ribbon ends).
 */
function buildCrownArcMesh(columns, palette, opts = {}) {
  const { capStart = true, capEnd = true } = opts;
  const builder = buildColoredTriangles();

  const R_WALL_BASE = 0.98;
  const THICK_BASE = 0.16;

  function getProfilePoints(col) {
    const flare = col.outerFlare ?? 0.11;
    const bandTopY = col.bandTopY ?? 0.22;
    const topY = col.topY ?? bandTopY;
    const rise = Math.max(0, topY - bandTopY);
    const tipTaper = col.tipTaper ?? Math.max(0.28, 1.0 - rise * 0.95);
    const topThick = THICK_BASE * tipTaper;

    const rCollarBot = 1.00;
    const rCollarMid = 1.075;
    const rCollarTop = 1.032;
    const rBandBot = R_WALL_BASE;
    const rBandTop = R_WALL_BASE + flare;
    const rPeakOuter = rBandTop + rise * 0.14;

    const rInnerBot = 0.78;
    const rInnerMid = rBandBot - THICK_BASE;
    const rInnerTop = Math.max(0.84, rPeakOuter - topThick);

    return {
      p0: cylPt(col.deg, rCollarBot, -0.58),
      p1: cylPt(col.deg, rCollarMid, -0.50),
      p2: cylPt(col.deg, rCollarTop, -0.37),
      p3: cylPt(col.deg, rBandBot, -0.37),
      p4: cylPt(col.deg, rBandTop, bandTopY),
      p5: cylPt(col.deg, rPeakOuter, topY),
      p6: cylPt(col.deg, rInnerTop, topY - (rise > 0.35 ? 0.03 : 0.02)),
      p7: cylPt(col.deg, rInnerMid, -0.34),
      p8: cylPt(col.deg, rInnerBot, -0.58),
    };
  }

  const profiles = columns.map(getProfilePoints);

  for (let i = 0; i < profiles.length - 1; i++) {
    const L = profiles[i];
    const R = profiles[i + 1];

    builder.pushQuad(L.p0, R.p0, R.p1, L.p1, palette.collarLip);
    builder.pushQuad(L.p1, R.p1, R.p2, L.p2, palette.collarBand);
    builder.pushQuad(L.p2, R.p2, R.p3, L.p3, palette.rimTop);
    builder.pushQuad(L.p3, R.p3, R.p4, L.p4, palette.outerBand);
    builder.pushQuad(L.p4, R.p4, R.p5, L.p5, palette.spire);
    builder.pushQuad(L.p5, R.p5, R.p6, L.p6, palette.rimTop);
    builder.pushQuad(L.p6, R.p6, R.p7, L.p7, palette.innerWall);
    builder.pushQuad(L.p7, R.p7, R.p8, L.p8, palette.collarLip);
    builder.pushQuad(L.p8, R.p8, R.p0, L.p0, palette.collarLip);
  }

  function addCap(P, reverse) {
    const tris = [
      [P.p0, P.p1, P.p7],
      [P.p1, P.p2, P.p7],
      [P.p2, P.p3, P.p7],
      [P.p3, P.p4, P.p7],
      [P.p4, P.p5, P.p6],
      [P.p4, P.p6, P.p7],
      [P.p0, P.p7, P.p8],
    ];
    for (const [a, b, c] of tris) {
      if (reverse) builder.pushTri(a, c, b, palette.cutFace);
      else builder.pushTri(a, b, c, palette.cutFace);
    }
  }

  if (capStart) addCap(profiles[0], true);
  if (capEnd) addCap(profiles[profiles.length - 1], false);

  return builder.toGeometry();
}

function buildSocketOrGemGroup(opts) {
  const {
    deg,
    yCenter = -0.055,
    radius = 1.03,
    halfW = 0.145,
    halfH = 0.215,
    bezelThick = 0.052,
    bezelDepth = 0.048,
    gemDepth = 0.105,
    isStoneEmpty = false,
    bezelPal,
    gemFacets,
    isWhiteKeystone = false,
    isIgnitedWhite = false,
  } = opts;

  const group = new THREE.Group();
  const pivot = new THREE.Group();
  const th = (deg * Math.PI) / 180;
  pivot.position.set(Math.sin(th) * radius, yCenter, Math.cos(th) * radius);
  pivot.rotation.y = th;
  pivot.rotation.x = -0.14;

  const frameB = buildColoredTriangles();
  const ow = halfW + bezelThick;
  const oh = halfH + bezelThick;
  const iw = halfW * 0.94;
  const ih = halfH * 0.94;

  const outerPts = [
    [0, oh, 0],
    [ow, 0, 0],
    [0, -oh, 0],
    [-ow, 0, 0],
  ];
  const rimPts = [
    [0, oh * 0.88, bezelDepth],
    [ow * 0.88, 0, bezelDepth],
    [0, -oh * 0.88, bezelDepth],
    [-ow * 0.88, 0, bezelDepth],
  ];
  const innerRimPts = [
    [0, ih, bezelDepth],
    [iw, 0, bezelDepth],
    [0, -ih, bezelDepth],
    [-iw, 0, bezelDepth],
  ];
  const wellBottomPts = [
    [0, ih * 0.82, -0.015],
    [iw * 0.82, 0, -0.015],
    [0, -ih * 0.82, -0.015],
    [-iw * 0.82, 0, -0.015],
  ];

  const outerSideColors = [
    bezelPal.bezelRim,
    bezelPal.bezelOuter,
    bezelPal.bezelOuter,
    bezelPal.bezelRim,
  ];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    frameB.pushQuad(outerPts[i], rimPts[i], rimPts[n], outerPts[n], outerSideColors[i]);
    frameB.pushQuad(rimPts[i], innerRimPts[i], innerRimPts[n], rimPts[n], bezelPal.bezelRim);
    frameB.pushQuad(
      innerRimPts[i],
      wellBottomPts[i],
      wellBottomPts[n],
      innerRimPts[n],
      isStoneEmpty ? bezelPal.socketRecess : bezelPal.innerWall,
    );
  }
  if (isStoneEmpty) {
    frameB.pushTri(wellBottomPts[0], wellBottomPts[1], wellBottomPts[2], bezelPal.socketRecess);
    frameB.pushTri(wellBottomPts[0], wellBottomPts[2], wellBottomPts[3], bezelPal.socketRecess);
  }

  const bezelMesh = new THREE.Mesh(frameB.toGeometry(), isStoneEmpty ? stoneMat : goldMat);
  bezelMesh.castShadow = true;
  bezelMesh.receiveShadow = true;
  pivot.add(bezelMesh);

  if (!isStoneEmpty && gemFacets) {
    const gemB = buildColoredTriangles();
    const baseZ = bezelDepth * 0.86;
    const tipZ = bezelDepth + gemDepth;
    const gTop = [0, ih * 0.96, baseZ];
    const gRight = [iw * 0.96, 0, baseZ];
    const gBot = [0, -ih * 0.96, baseZ];
    const gLeft = [-iw * 0.96, 0, baseZ];
    const apex = [0, 0, tipZ];

    gemB.pushTri(gLeft, apex, gTop, gemFacets[0]);
    gemB.pushTri(gTop, apex, gRight, gemFacets[1]);
    gemB.pushTri(gLeft, gBot, apex, gemFacets[2]);
    gemB.pushTri(apex, gBot, gRight, gemFacets[3]);

    const mat = isWhiteKeystone
      ? isIgnitedWhite
        ? whiteKeystoneMat
        : dormantKeystoneMat
      : gemMat;
    const gemMesh = new THREE.Mesh(gemB.toGeometry(), mat);
    gemMesh.castShadow = true;
    pivot.add(gemMesh);
  }

  group.add(pivot);
  return group;
}

function buildCenterSpearHalf(side, pal, overlapAcrossZero = 0) {
  const sign = side === 'left' ? -1 : 1;
  const builder = buildColoredTriangles();

  const zOuterBase = 1.07;
  const zInnerBase = 0.89;
  const zShoulderOut = 1.15;
  const zShoulderIn = 0.96;
  const zTip = 1.13;
  const xSeam = side === 'left' ? overlapAcrossZero : 0;

  const baseW = 0.145 * sign;
  const neckW = 0.092 * sign;
  const shoulderW = 0.215 * sign;

  const pWaistOutEdge = [neckW, 0.50, zOuterBase + 0.02];
  const pWaistOutMid = [xSeam, 0.50, zOuterBase + 0.05];
  const pWaistInEdge = [neckW * 0.88, 0.49, zInnerBase];
  const pWaistInMid = [xSeam, 0.49, zInnerBase + 0.02];

  const pBaseOutEdge = [baseW, 0.28, zOuterBase];
  const pBaseOutMid = [xSeam, 0.30, zOuterBase + 0.02];
  const pBaseInEdge = [baseW * 0.88, 0.27, zInnerBase];
  const pBaseInMid = [xSeam, 0.28, zInnerBase];

  const pShOutEdge = [shoulderW, 0.72, zShoulderOut - 0.02];
  const pShOutMid = [xSeam, 0.73, zShoulderOut + 0.05];
  const pShInEdge = [shoulderW * 0.86, 0.70, zShoulderIn];
  const pShInMid = [xSeam, 0.70, zShoulderIn];

  const pTipTop = [xSeam, 1.24, zTip];

  function orderedQuad(a, b, c, d, col) {
    if (side === 'left') builder.pushQuad(a, b, c, d, col);
    else builder.pushQuad(a, d, c, b, col);
  }
  function orderedTri(a, b, c, col) {
    if (side === 'left') builder.pushTri(a, b, c, col);
    else builder.pushTri(a, c, b, col);
  }

  const mainCol = side === 'left' ? pal.rimTop : pal.spire;
  const sideCol = side === 'left' ? pal.spire : pal.collarBand;
  const topCol = side === 'left' ? pal.rimTop : pal.outerBand;

  orderedQuad(pBaseOutEdge, pBaseOutMid, pWaistOutMid, pWaistOutEdge, sideCol);
  orderedQuad(pWaistOutEdge, pWaistOutMid, pShOutMid, pShOutEdge, mainCol);
  orderedTri(pShOutEdge, pShOutMid, pTipTop, topCol);

  orderedQuad(pWaistInEdge, pWaistInMid, pBaseInMid, pBaseInEdge, pal.innerWall);
  orderedQuad(pShInEdge, pShInMid, pWaistInMid, pWaistInEdge, pal.innerWall);
  orderedTri(pShInMid, pShInEdge, pTipTop, pal.innerWall);

  orderedQuad(pBaseInEdge, pBaseOutEdge, pWaistOutEdge, pWaistInEdge, sideCol);
  orderedQuad(pWaistInEdge, pWaistOutEdge, pShOutEdge, pShInEdge, pal.rimTop);
  orderedTri(pShInEdge, pShOutEdge, pTipTop, sideCol);

  orderedQuad(pBaseOutMid, pBaseInMid, pWaistInMid, pWaistOutMid, pal.cutFace);
  orderedQuad(pWaistOutMid, pWaistInMid, pShInMid, pShOutMid, pal.cutFace);
  orderedTri(pShOutMid, pShInMid, pTipTop, pal.cutFace);

  const mesh = new THREE.Mesh(builder.toGeometry(), pal === GOLD_PAL ? goldMat : stoneMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createSlotGroup(slotIndex, isGold) {
  const pal = isGold ? GOLD_PAL : STONE_PAL;
  const group = new THREE.Group();

  let cols;
  let gemDeg = 0;

  if (slotIndex === 0) {
    // Far-Left Wing (-84° to -41°), peak at -63°, gem front-readable at -52°
    cols = [
      { deg: -84, topY: 0.24, bandTopY: 0.20, outerFlare: 0.10, tipTaper: 0.82 },
      { deg: -72, topY: 0.62, bandTopY: 0.22, outerFlare: 0.16, tipTaper: 0.54 },
      { deg: -63, topY: 1.06, bandTopY: 0.24, outerFlare: 0.24, tipTaper: 0.26 },
      { deg: -52, topY: 0.50, bandTopY: 0.23, outerFlare: 0.15, tipTaper: 0.60 },
      { deg: -41, topY: 0.26, bandTopY: 0.21, outerFlare: 0.12, tipTaper: 0.85 },
      // Tiny hidden slip-joint tongue tucked behind Slot 1
      { deg: -39.8, topY: 0.26, bandTopY: 0.21, outerFlare: 0.115, tipTaper: 0.85 },
    ];
    gemDeg = -51.5;
  } else if (slotIndex === 1) {
    // Inner-Left Wing + Left half of Center Spear (-41° to 0°)
    cols = [
      { deg: -41, topY: 0.26, bandTopY: 0.21, outerFlare: 0.12, tipTaper: 0.85 },
      { deg: -34, topY: 0.52, bandTopY: 0.23, outerFlare: 0.15, tipTaper: 0.56 },
      { deg: -28, topY: 0.78, bandTopY: 0.24, outerFlare: 0.18, tipTaper: 0.34 },
      { deg: -20, topY: 0.42, bandTopY: 0.23, outerFlare: 0.14, tipTaper: 0.65 },
      { deg: -12, topY: 0.25, bandTopY: 0.22, outerFlare: 0.12, tipTaper: 0.88 },
      { deg: 0.5, topY: 0.34, bandTopY: 0.24, outerFlare: 0.135, tipTaper: 0.82 },
    ];
    gemDeg = -28;
    group.add(buildCenterSpearHalf('left', pal, 0.005));
  } else if (slotIndex === 2) {
    // Right half of Center Spear + Inner-Right Wing (0° to +41°)
    cols = [
      { deg: 0, topY: 0.34, bandTopY: 0.24, outerFlare: 0.14, tipTaper: 0.82 },
      { deg: 12, topY: 0.25, bandTopY: 0.22, outerFlare: 0.12, tipTaper: 0.88 },
      { deg: 20, topY: 0.42, bandTopY: 0.23, outerFlare: 0.14, tipTaper: 0.65 },
      { deg: 28, topY: 0.78, bandTopY: 0.24, outerFlare: 0.18, tipTaper: 0.34 },
      { deg: 34, topY: 0.52, bandTopY: 0.23, outerFlare: 0.15, tipTaper: 0.56 },
      { deg: 41, topY: 0.26, bandTopY: 0.21, outerFlare: 0.12, tipTaper: 0.85 },
    ];
    gemDeg = 28;
    group.add(buildCenterSpearHalf('right', pal, 0));
  } else {
    // Far-Right Wing (+41° to +84°)
    cols = [
      { deg: 39.8, topY: 0.26, bandTopY: 0.21, outerFlare: 0.115, tipTaper: 0.85 },
      { deg: 41, topY: 0.26, bandTopY: 0.21, outerFlare: 0.12, tipTaper: 0.85 },
      { deg: 52, topY: 0.50, bandTopY: 0.23, outerFlare: 0.15, tipTaper: 0.60 },
      { deg: 63, topY: 1.06, bandTopY: 0.24, outerFlare: 0.24, tipTaper: 0.26 },
      { deg: 72, topY: 0.62, bandTopY: 0.22, outerFlare: 0.16, tipTaper: 0.54 },
      { deg: 84, topY: 0.24, bandTopY: 0.20, outerFlare: 0.10, tipTaper: 0.82 },
    ];
    gemDeg = 51.5;
  }

  const arcMesh = new THREE.Mesh(buildCrownArcMesh(cols, pal), isGold ? goldMat : stoneMat);
  arcMesh.castShadow = true;
  arcMesh.receiveShadow = true;
  group.add(arcMesh);

  const isOuter = slotIndex === 0 || slotIndex === 3;
  group.add(
    buildSocketOrGemGroup({
      deg: gemDeg,
      yCenter: -0.06,
      radius: 1.032,
      halfW: isOuter ? 0.132 : 0.145,
      halfH: isOuter ? 0.195 : 0.205,
      bezelThick: 0.046,
      bezelDepth: 0.045,
      gemDepth: 0.095,
      isStoneEmpty: !isGold,
      bezelPal: pal,
      gemFacets: isGold ? GEM_FACETS[slotIndex] : null,
    }),
  );

  return group;
}

function createBackGroup(isGold) {
  const pal = isGold ? GOLD_PAL : STONE_PAL;
  const group = new THREE.Group();
  const cols = [
    { deg: 83.2, topY: 0.24, bandTopY: 0.20, outerFlare: 0.10, tipTaper: 0.82 },
    { deg: 100, topY: 0.40, bandTopY: 0.22, outerFlare: 0.12, tipTaper: 0.62 },
    { deg: 118, topY: 0.76, bandTopY: 0.24, outerFlare: 0.16, tipTaper: 0.34 },
    { deg: 138, topY: 0.30, bandTopY: 0.22, outerFlare: 0.11, tipTaper: 0.75 },
    { deg: 158, topY: 0.66, bandTopY: 0.23, outerFlare: 0.14, tipTaper: 0.40 },
    { deg: 180, topY: 0.32, bandTopY: 0.22, outerFlare: 0.11, tipTaper: 0.75 },
    { deg: 202, topY: 0.66, bandTopY: 0.23, outerFlare: 0.14, tipTaper: 0.40 },
    { deg: 222, topY: 0.30, bandTopY: 0.22, outerFlare: 0.11, tipTaper: 0.75 },
    { deg: 242, topY: 0.76, bandTopY: 0.24, outerFlare: 0.16, tipTaper: 0.34 },
    { deg: 260, topY: 0.40, bandTopY: 0.22, outerFlare: 0.12, tipTaper: 0.62 },
    { deg: 276.8, topY: 0.24, bandTopY: 0.20, outerFlare: 0.10, tipTaper: 0.82 },
  ];
  const mesh = new THREE.Mesh(buildCrownArcMesh(cols, pal), isGold ? goldMat : stoneMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function createKeystoneGroup(isIgnited) {
  const group = new THREE.Group();
  // Pure Luminous White center keystone with rich warm honey-gold bezel when united
  group.add(
    buildSocketOrGemGroup({
      deg: 0,
      yCenter: -0.025,
      radius: 1.045,
      halfW: 0.225,
      halfH: 0.285,
      bezelThick: 0.064,
      bezelDepth: 0.062,
      gemDepth: 0.145,
      isStoneEmpty: false,
      bezelPal: isIgnited ? GOLD_PAL : STONE_PAL,
      gemFacets: isIgnited ? GEM_FACETS.whiteIgnited : GEM_FACETS.whiteDormant,
      isWhiteKeystone: true,
      isIgnitedWhite: isIgnited,
    }),
  );

  if (isIgnited) {
    const sb = buildColoredTriangles();
    const white = C(0xffffff);
    const z0 = 1.245;
    const zTip = 1.275;
    const yc = -0.04;
    const arm = 0.095;
    const waist = 0.024;
    const c = [0, yc, zTip];
    const pts = [
      [0, yc + arm * 1.32, z0],
      [waist, yc + waist, z0],
      [arm, yc, z0],
      [waist, yc - waist, z0],
      [0, yc - arm * 1.32, z0],
      [-waist, yc - waist, z0],
      [-arm, yc, z0],
      [-waist, yc + waist, z0],
    ];
    for (let i = 0; i < pts.length; i++) {
      sb.pushTri(pts[i], c, pts[(i + 1) % pts.length], white);
    }
    const starMesh = new THREE.Mesh(sb.toGeometry(), whiteKeystoneMat);
    group.add(starMesh);
  }
  return group;
}

function clearSceneMeshes() {
  for (let i = scene.children.length - 1; i >= 0; i--) {
    const ch = scene.children[i];
    if (!ch.isLight) scene.remove(ch);
  }
}

window.renderSingleLayer = (layerSpec) => {
  clearSceneMeshes();

  if (layerSpec.kind === 'shard') {
    renderer.setSize(S_SHARD, S_SHARD, false);
    camera.aspect = 1.0;
    camera.updateProjectionMatrix();

    const s = layerSpec.slot;
    const g = createSlotGroup(s, true);
    const centerDeg = s === 0 ? -58 : s === 1 ? -20 : s === 2 ? 20 : 58;
    const pivot = new THREE.Group();
    g.rotation.y = (-centerDeg * Math.PI) / 180;
    pivot.add(g);
    const box = new THREE.Box3().setFromObject(pivot);
    const ctr = new THREE.Vector3();
    box.getCenter(ctr);
    pivot.position.sub(ctr);
    scene.add(pivot);
    camera.position.set(0, 0.72, 3.45);
    camera.lookAt(0, 0, 0);
  } else {
    renderer.setSize(W_CROWN, H_CROWN, false);
    camera.aspect = W_CROWN / H_CROWN;
    camera.updateProjectionMatrix();
    camera.position.set(0.0, 1.44, 4.02);
    camera.lookAt(0, 0.14, 0);

    if (layerSpec.kind === 'back') {
      scene.add(createBackGroup(layerSpec.gold));
    } else if (layerSpec.kind === 'slot') {
      scene.add(createSlotGroup(layerSpec.slot, layerSpec.gold));
    } else if (layerSpec.kind === 'keystone') {
      scene.add(createKeystoneGroup(layerSpec.ignited));
    } else if (layerSpec.kind === 'full') {
      scene.add(createBackGroup(true));
      for (let s = 0; s < 4; s++) scene.add(createSlotGroup(s, true));
      scene.add(createKeystoneGroup(true));
    }
  }

  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
};

window.__READY__ = true;
</script>
</body>
</html>`;

function buildPreviewHtml(previewData) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body {
    margin: 0;
    padding: 24px;
    background: #141c2f;
    font-family: -apple-system, BlinkMacSystemFont, sans-serif;
    color: #fff3c4;
  }
  h2 { margin: 0 0 16px; font-size: 19px; letter-spacing: 0.03em; }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .card {
    border-radius: 16px;
    padding: 14px;
    border: 2px solid rgba(255,224,130,0.28);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .card.bg-navy { background: radial-gradient(ellipse at 50% 45%, #243356 0%, #11192c 100%); }
  .card.bg-grass { background: linear-gradient(180deg, #5da832 0%, #4e9228 100%); }
  .card.bg-snow { background: linear-gradient(180deg, #d7e2f0 0%, #b8c9dc 100%); color: #1d2b4a; }
  .stage { position: relative; width: 248px; height: 186px; }
  .stage.hud { width: 74px; height: 56px; filter: drop-shadow(0 2px 4px rgba(10,16,32,0.45)); }
  .stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  .label { font-weight: 800; font-size: 13.5px; text-align: center; }
  .shard-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-top: 18px; }
  .shard-card {
    background: #1d2842;
    border: 2px solid rgba(255,224,130,0.28);
    border-radius: 14px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .shard-card img { width: 136px; height: 136px; object-fit: contain; display: block; }
</style>
</head>
<body>
  <h2>3D Low-Poly Modular Star-Crown v2 (Pure White Center Jewel + High-Contrast Back Stone)</h2>
  <div class="grid">
    ${previewData.states
      .map(
        (st) => `
      <div class="card ${st.bg}">
        <div class="stage ${st.hud ? 'hud' : ''}">
          ${st.layers.map((src) => `<img src="${src}" />`).join('')}
        </div>
        <div class="label">${st.label}</div>
      </div>`,
      )
      .join('')}
  </div>
  <div class="shard-row">
    ${[0, 1, 2, 3]
      .map(
        (s) => `
      <div class="shard-card">
        <img src="/assets/crown/crown-shard-${s}.webp" />
        <div class="label">Shard ${s}</div>
      </div>`,
      )
      .join('')}
  </div>
</body>
</html>`;
}

function buildSizzleRefHtml(crownFullDataUrl) {
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;width:1024px;height:768px;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 60%, #ffe6b8 0%, #c8b29a 36%, #4a5d80 78%, #283652 100%);">
  <img src="${crownFullDataUrl}" style="width:760px;height:570px;object-fit:contain;filter:drop-shadow(0 18px 28px rgba(48,28,4,0.34));" />
</body>
</html>`;
}

function writeDataUrlToWebp(dataUrl, webpPath, targetW = 512, targetH = 384) {
  const b64 = dataUrl.split(',')[1];
  const tmpPng = webpPath.replace(/\.webp$/, '.tmp.png');
  fs.writeFileSync(tmpPng, Buffer.from(b64, 'base64'));
  execFileSync(
    CWEBP_PATH,
    [
      '-q',
      '96',
      '-alpha_q',
      '100',
      '-m',
      '6',
      '-resize',
      String(targetW),
      String(targetH),
      tmpPng,
      '-o',
      webpPath,
    ],
    { stdio: 'pipe' },
  );
  fs.unlinkSync(tmpPng);
}

let previewHtml = '<html></html>';
let sizzleRefHtml = '<html></html>';

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/render.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(RENDER_HTML);
    return;
  }
  if (urlPath === '/preview.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(previewHtml);
    return;
  }
  if (urlPath === '/sizzle_ref.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(sizzleRefHtml);
    return;
  }
  if (urlPath.startsWith('/three/')) {
    const filePath = path.join(THREE_BUILD_DIR, urlPath.slice('/three/'.length));
    if (fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }
  if (urlPath.startsWith('/assets/crown/')) {
    const filePath = path.join(OUT_CROWN_DIR, urlPath.slice('/assets/crown/'.length));
    if (fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'image/webp' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise((res) => server.listen(0, '127.0.0.1', res));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}`;

const profileDir = path.join(SCRATCH_QA_DIR, `chrome_crown_${Date.now()}`);
fs.mkdirSync(profileDir, { recursive: true });

const proc = spawn(
  CHROME_PATH,
  [
    '--headless=new',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    '--hide-scrollbars',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--window-size=1024,768',
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

const procExited = new Promise((resolve) => proc.once('exit', resolve));

try {
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout')), 12000);
    const onData = (chunk) => {
      const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
  });

  const cdpPort = wsUrl.match(/:(\d+)\//)[1];
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((res) => ws.addEventListener('open', res, { once: true }));

  let msgId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const data = JSON.parse(ev.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(new Error(data.error.message));
      else resolve(data.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text + ' ' + (res.exceptionDetails.exception?.description || ''));
    }
    return res.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1024,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await send('Page.navigate', { url: `${origin}/render.html` });
  for (let i = 0; i < 60; i++) {
    const ready = await evalJs('Boolean(window.__READY__)');
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  const jobs = [
    { file: 'crown-back-gold.webp', spec: { kind: 'back', gold: true }, w: 512, h: 384 },
    { file: 'crown-back-stone.webp', spec: { kind: 'back', gold: false }, w: 512, h: 384 },
    { file: 'crown-keystone-white.webp', spec: { kind: 'keystone', ignited: true }, w: 512, h: 384 },
    { file: 'crown-keystone-dormant.webp', spec: { kind: 'keystone', ignited: false }, w: 512, h: 384 },
    { file: 'crown-full.webp', spec: { kind: 'full' }, w: 512, h: 384 },
  ];

  for (let s = 0; s < 4; s++) {
    jobs.push({ file: `crown-slot-${s}-gold.webp`, spec: { kind: 'slot', slot: s, gold: true }, w: 512, h: 384 });
    jobs.push({ file: `crown-slot-${s}-stone.webp`, spec: { kind: 'slot', slot: s, gold: false }, w: 512, h: 384 });
    jobs.push({ file: `crown-shard-${s}.webp`, spec: { kind: 'shard', slot: s }, w: 384, h: 384 });
  }

  let crownFullDataUrl = '';
  for (const job of jobs) {
    const dataUrl = await evalJs(`window.renderSingleLayer(${JSON.stringify(job.spec)})`);
    if (job.file === 'crown-full.webp') crownFullDataUrl = dataUrl;
    const outPath = path.join(OUT_CROWN_DIR, job.file);
    writeDataUrlToWebp(dataUrl, outPath, job.w, job.h);
    const sz = fs.statSync(outPath).size;
    console.log(`Rendered ${job.file} (${sz} bytes)`);
  }

  sizzleRefHtml = buildSizzleRefHtml(crownFullDataUrl);
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1024,
    height: 768,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: `${origin}/sizzle_ref.html` });
  await new Promise((r) => setTimeout(r, 400));
  const refShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(SIZZLE_REF_OUT, Buffer.from(refShot.data, 'base64'));
  console.log('Saved sizzle ref:', SIZZLE_REF_OUT);

  const layerList = (goldSlots, ignited) => {
    const set = new Set(goldSlots);
    const isComplete = set.size >= 4;
    return [
      `/assets/crown/crown-back-${isComplete ? 'gold' : 'stone'}.webp`,
      `/assets/crown/crown-slot-0-${set.has(0) ? 'gold' : 'stone'}.webp`,
      `/assets/crown/crown-slot-3-${set.has(3) ? 'gold' : 'stone'}.webp`,
      `/assets/crown/crown-slot-1-${set.has(1) ? 'gold' : 'stone'}.webp`,
      `/assets/crown/crown-slot-2-${set.has(2) ? 'gold' : 'stone'}.webp`,
      `/assets/crown/crown-keystone-${ignited ? 'white' : 'dormant'}.webp`,
    ];
  };

  previewHtml = buildPreviewHtml({
    states: [
      { bg: 'bg-navy', label: '1/4 Humans (Blue + White Keystone)', layers: layerList([0], false) },
      { bg: 'bg-navy', label: '2/4 Humans+Elves (Blue+Green+White)', layers: layerList([0, 1], false) },
      { bg: 'bg-navy', label: '3/4 Humans+Elves+Dwarves', layers: layerList([0, 1, 2], false) },
      { bg: 'bg-navy', label: '4/4 Complete Reforged (Ignited White)', layers: layerList([0, 1, 2, 3], true) },
      { bg: 'bg-grass', label: 'HUD Scale on Grass (1/4)', hud: true, layers: layerList([0], false) },
      { bg: 'bg-snow', label: 'HUD Scale on Light Tile (4/4)', hud: true, layers: layerList([0, 1, 2, 3], true) },
    ],
  });

  await send('Emulation.setDeviceMetricsOverride', {
    width: 960,
    height: 820,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: `${origin}/preview.html` });
  await new Promise((r) => setTimeout(r, 450));
  const previewShot = await send('Page.captureScreenshot', { format: 'png' });
  const previewPath = path.join(SCRATCH_QA_DIR, 'crown_states_preview.png');
  fs.writeFileSync(previewPath, Buffer.from(previewShot.data, 'base64'));
  console.log('Saved composition preview:', previewPath);

  ws.close();
} finally {
  proc.kill('SIGTERM');
  await Promise.race([procExited, new Promise((r) => setTimeout(r, 1500))]);
  server.close();
  try {
    fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 });
  } catch {
    // Non-fatal temp profile cleanup race after rendering finished
  }
}
