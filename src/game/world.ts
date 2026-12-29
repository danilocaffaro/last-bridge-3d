import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { BRIDGE_HALF_WIDTH, BRIDGE_WIDTH, FIRING_LINE_Z } from './config';
import {
  createBridgePBRTextures,
  createRoadsideCarMesh,
  createSkyscraperPBR,
} from './models';
import type { StageConfig } from './types';

export class GameWorld {
  public readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly sky: Sky;
  private readonly water: Water;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly towerMat: THREE.MeshStandardMaterial;
  private readonly guideRailMat: THREE.MeshBasicMaterial;
  private readonly firingLineMat: THREE.MeshBasicMaterial;
  private readonly roofBeacons: THREE.MeshBasicMaterial[] = [];
  private readonly ambientMotes: THREE.Points;
  private readonly sunDir = new THREE.Vector3();
  private time = 0;

  constructor(scene: THREE.Scene, waterNormals: THREE.Texture) {
    this.scene = scene;
    this.fog = new THREE.FogExp2(0xd8c8b6, 0.0068);
    scene.fog = this.fog;

    // Physically-based Preetham Atmospheric Sky
    this.sky = new Sky();
    this.sky.scale.setScalar(4500);
    scene.add(this.sky);

    // Three-point cinematic daylight / golden-hour lighting
    this.hemiLight = new THREE.HemisphereLight(0xcde2ff, 0x3b352d, 0.85);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe6c2, 2.75);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -18;
    this.sunLight.shadow.camera.right = 18;
    this.sunLight.shadow.camera.top = 34;
    this.sunLight.shadow.camera.bottom = -95;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);

    const fill = new THREE.DirectionalLight(0x7aa6d6, 0.55);
    fill.position.set(-22, 16, -40);
    scene.add(fill);

    // Real-time Planar Reflection Ocean (reflects towers, skyline, jet, sky & explosions!)
    this.water = new Water(new THREE.PlaneGeometry(460, 460), {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals,
      sunDirection: new THREE.Vector3(0.4, 0.25, -0.88).normalize(),
      sunColor: 0xffe4b8,
      waterColor: 0x0b3a59,
      distortionScale: 2.8,
      fog: true,
    });
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(0, -6.8, -60);
    scene.add(this.water);

    // Photorealistic weathered wet-puddle highway bridge deck (normal + roughness PBR!)
    const pbr = createBridgePBRTextures();
    const deckMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: pbr.roughnessMap,
      roughness: 0.95,
      metalness: 0.14,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_WIDTH, 1.9, 134), deckMat);
    deck.position.set(0, -0.95, -46);
    deck.receiveShadow = true;
    scene.add(deck);

    // Concrete Jersey barriers, sidewalks, steel handrails & reflective cat's-eye road studs
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7c858f, roughness: 0.9, metalness: 0.05 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c343e, roughness: 0.38, metalness: 0.8 });
    const studMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.15, 0.25) });
    const studGeo = new THREE.BoxGeometry(0.14, 0.06, 0.22);

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.8, 134), concreteMat);
      curb.position.set(side * (BRIDGE_HALF_WIDTH + 0.48), 0.4, -46);
      curb.receiveShadow = true;
      curb.castShadow = true;
      scene.add(curb);

      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 134), steelMat);
      railTop.position.set(side * (BRIDGE_HALF_WIDTH + 0.65), 1.32, -46);
      scene.add(railTop);

      for (let z = 12; z >= -80; z -= 6) {
        const stud = new THREE.Mesh(studGeo, studMat);
        stud.position.set(side * (BRIDGE_HALF_WIDTH - 0.55), 0.035, z);
        scene.add(stud);
      }
    }

    // Subtle tactical AR guide strips along lane edges
    this.guideRailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.2, 0.85, 1.2),
      transparent: true,
      opacity: 0.38,
    });
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 102), this.guideRailMat);
      strip.position.set(side * (BRIDGE_HALF_WIDTH - 0.14), 0.04, -42);
      scene.add(strip);
    }

    // Grounded Tactical Firing Line & weathered flank sandbags
    this.firingLineMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.25, 1.25, 1.8),
      transparent: true,
      opacity: 0.68,
    });
    const firingStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(BRIDGE_WIDTH - 0.8, 0.22),
      this.firingLineMat
    );
    firingStrip.rotation.x = -Math.PI / 2;
    firingStrip.position.set(0, 0.025, FIRING_LINE_Z);
    scene.add(firingStrip);

    this.buildFlankSandbags();
    this.buildShoulderProps();

    // Weathered Crimson Steel Golden Gate Suspension Towers
    this.towerMat = new THREE.MeshStandardMaterial({
      color: 0xa62626,
      roughness: 0.44,
      metalness: 0.52,
    });
    this.buildSuspensionBridge();
    this.buildStreetlamps();
    this.buildCoastlinesAndSkyline();

    // Subtle drifting golden atmospheric dust/ember motes
    const moteCount = 120;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 30;
      motePos[i * 3 + 1] = 1 + Math.random() * 14;
      motePos[i * 3 + 2] = 16 - Math.random() * 96;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xffe8bd,
      size: 0.18,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ambientMotes = new THREE.Points(moteGeo, moteMat);
    scene.add(this.ambientMotes);
  }

  private buildFlankSandbags(): void {
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x9c8662, roughness: 0.94, metalness: 0.0 });
    const bagGeo = new THREE.CapsuleGeometry(0.2, 0.42, 4, 8);
    bagGeo.rotateZ(Math.PI / 2);

    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const bag = new THREE.Mesh(bagGeo, bagMat);
          bag.position.set(
            side * (BRIDGE_HALF_WIDTH - 0.85 - col * 0.55),
            0.2 + row * 0.32,
            FIRING_LINE_Z + 0.1 + row * 0.06
          );
          bag.rotation.y = side * 0.14;
          bag.castShadow = true;
          bag.receiveShadow = true;
          this.scene.add(bag);
        }
      }
    }
  }

  private buildShoulderProps(): void {
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xd95716, roughness: 0.55 });
    const coneGeo = new THREE.ConeGeometry(0.2, 0.54, 8);
    const conePositions: Array<[number, number]> = [
      [-5.35, -3.5],
      [5.35, -10.5],
      [-5.35, -24.5],
      [5.35, -32.0],
      [-5.35, -48.5],
      [5.35, -56.0],
    ];
    for (const [cx, cz] of conePositions) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(cx, 0.27, cz);
      cone.castShadow = true;
      this.scene.add(cone);
    }

    const carA = createRoadsideCarMesh(0x7a1f1f);
    carA.position.set(-7.65, -0.1, -28);
    carA.rotation.set(0.03, 0.32, -0.06);
    this.scene.add(carA);

    const carB = createRoadsideCarMesh(0x8c7332);
    carB.position.set(7.7, -0.1, -46);
    carB.rotation.set(-0.02, -0.25, 0.05);
    this.scene.add(carB);
  }

  private buildSuspensionBridge(): void {
    const towerZPositions = [-16, -64];
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x262d36, metalness: 0.82, roughness: 0.3 });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.9 });

    for (const tz of towerZPositions) {
      for (const side of [-1, 1]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, 8.6, 3.4), pierMat);
        pier.position.set(side * (BRIDGE_HALF_WIDTH + 1.4), -4.6, tz);
        this.scene.add(pier);

        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.35, 21.5, 1.65), this.towerMat);
        leg.position.set(side * (BRIDGE_HALF_WIDTH + 1.4), 9.8, tz);
        leg.castShadow = true;
        this.scene.add(leg);

        const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.2) });
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), beaconMat);
        beacon.position.set(side * (BRIDGE_HALF_WIDTH + 1.4), 20.9, tz);
        this.scene.add(beacon);
        this.roofBeacons.push(beaconMat);
      }

      for (const hy of [14.2, 18.8]) {
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(BRIDGE_WIDTH + 4.2, 1.15, 1.25),
          this.towerMat
        );
        beam.position.set(0, hy, tz);
        beam.castShadow = true;
        this.scene.add(beam);
      }

      for (const side of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.4, 0.32), steelDark);
        brace.position.set(side * 3.6, 16.5, tz);
        brace.rotation.z = side * 0.92;
        this.scene.add(brace);
      }
    }

    for (const side of [-1, 1]) {
      const cx = side * (BRIDGE_HALF_WIDTH + 1.4);
      const pts = [
        new THREE.Vector3(cx, 2.2, 18),
        new THREE.Vector3(cx, 19.6, -16),
        new THREE.Vector3(cx, 6.2, -40),
        new THREE.Vector3(cx, 19.6, -64),
        new THREE.Vector3(cx, 4.0, -98),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.16, 8, false), steelDark);
      this.scene.add(cable);

      const wireGeo = new THREE.CylinderGeometry(0.042, 0.042, 1, 5);
      for (let i = 1; i < 18; i++) {
        const p = curve.getPoint(i / 18);
        if (Math.abs(p.z - -16) < 2.2 || Math.abs(p.z - -64) < 2.2) continue;
        const h = Math.max(0.5, p.y - 1.2);
        const wire = new THREE.Mesh(wireGeo, steelDark);
        wire.scale.set(1, h, 1);
        wire.position.set(cx, 1.2 + h / 2, p.z);
        this.scene.add(wire);
      }
    }

    // Quarantine entry steel gantry framing the far horizon
    const archMat = new THREE.MeshStandardMaterial({ color: 0x202730, metalness: 0.72, roughness: 0.36 });
    const archL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.6), archMat);
    archL.position.set(-(BRIDGE_HALF_WIDTH + 0.9), 4.75, -86);
    this.scene.add(archL);
    const archR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.6), archMat);
    archR.position.set(BRIDGE_HALF_WIDTH + 0.9, 4.75, -86);
    this.scene.add(archR);
    const archTop = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_WIDTH + 3.2, 1.6, 1.8), archMat);
    archTop.position.set(0, 9.0, -86);
    this.scene.add(archTop);
  }

  private buildStreetlamps(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262d36, metalness: 0.82, roughness: 0.28 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 1.05) });
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffdf9e,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const poleGeo = new THREE.CylinderGeometry(0.075, 0.11, 5.2, 8);
    const armGeo = new THREE.BoxGeometry(1.2, 0.13, 0.13);
    const headGeo = new THREE.BoxGeometry(0.62, 0.14, 0.34);
    const postGeo = new THREE.BoxGeometry(0.32, 1.35, 0.32);
    const coneGeo = new THREE.ConeGeometry(2.1, 5.8, 12, 1, true);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x8a929b, roughness: 0.85 });

    for (let z = 14; z >= -80; z -= 10) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(side * (BRIDGE_HALF_WIDTH + 0.52), 0.75, z);
        this.scene.add(post);

        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(side * (BRIDGE_HALF_WIDTH + 0.55), 3.35, z);
        this.scene.add(pole);

        const arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(side * (BRIDGE_HALF_WIDTH + 0.02), 5.85, z);
        this.scene.add(arm);

        const head = new THREE.Mesh(headGeo, bulbMat);
        head.position.set(side * (BRIDGE_HALF_WIDTH - 0.38), 5.75, z);
        this.scene.add(head);

        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.set(side * (BRIDGE_HALF_WIDTH - 0.55), 2.8, z);
        this.scene.add(cone);
      }
    }
  }

  private buildCoastlinesAndSkyline(): void {
    // Realistic craggy coastal rock & dark pine cliffs
    const cliffMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    });

    // Architectural reflective curtain-wall skyscrapers with glowing interior windows!
    const spbr = createSkyscraperPBR();
    const skyMat = new THREE.MeshStandardMaterial({
      map: spbr.map,
      roughnessMap: spbr.roughnessMap,
      emissive: new THREE.Color(0xffdfa6),
      emissiveMap: spbr.emissiveMap,
      emissiveIntensity: 0.9,
      metalness: 0.78,
      roughness: 0.25,
    });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, metalness: 0.85, roughness: 0.25 });

    for (const side of [-1, 1]) {
      const terrainGeo = new THREE.PlaneGeometry(86, 230, 18, 32);
      terrainGeo.rotateX(-Math.PI / 2);
      const pos = terrainGeo.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);
      const cShore = new THREE.Color(0x3f4347);
      const cPine = new THREE.Color(0x2d4232);
      const cRidge = new THREE.Color(0x52575e);
      const tmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const shoreFactor = side > 0 ? (lx + 43) / 86 : (43 - lx) / 86;
        const ridge =
          Math.pow(shoreFactor, 1.35) * 20 +
          Math.sin(lz * 0.09 + side) * 5.2 * shoreFactor +
          Math.cos(lx * 0.16 - lz * 0.07) * 3.6 * shoreFactor;
        const y = -8.6 + ridge;
        pos.setY(i, y);

        if (y < -2.2) tmp.copy(cShore);
        else if (y < 8.5) tmp.copy(cPine).lerp(cShore, (Math.sin(lx * 0.5) * 0.5 + 0.5) * 0.25);
        else tmp.copy(cRidge);
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      terrainGeo.computeVertexNormals();

      const terrain = new THREE.Mesh(terrainGeo, cliffMat);
      terrain.position.set(side * 74, 0, -58);
      this.scene.add(terrain);

      for (let i = 0; i < 16; i++) {
        const h = 16 + Math.random() * 44;
        const w = 6.5 + Math.random() * 7;
        const d = 6.5 + Math.random() * 7.5;
        const bx = side * (44 + Math.random() * 38);
        const bz = -124 + i * 10.5 + Math.random() * 4;
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skyMat);
        b.position.set(bx, -3.8 + h / 2, bz);
        this.scene.add(b);

        if (h > 32) {
          const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 7.5, 6), spireMat);
          spire.position.set(bx, -3.8 + h + 3.75, bz);
          this.scene.add(spire);
          const bMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.2) });
          const dot = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), bMat);
          dot.position.set(bx, -3.8 + h + 7.5, bz);
          this.scene.add(dot);
          this.roofBeacons.push(bMat);
        }
      }
    }
  }

  public applyStageTheme(cfg: StageConfig, pmrem?: THREE.PMREMGenerator): THREE.WebGLRenderTarget | null {
    // Stage-driven Preetham physical sky parameters (golden hour, coastal morning, storm dusk!)
    const presets = [
      { elev: 18, azim: 128, turbidity: 5.5, rayleigh: 1.6, sunCol: 0xffe4b8, fog: 0xd0c6b8, fogDen: 0.0052, water: 0x0b3a59 },
      { elev: 12, azim: 134, turbidity: 7.5, rayleigh: 2.2, sunCol: 0xffb878, fog: 0xd4b296, fogDen: 0.0058, water: 0x0e334a },
      { elev: 24, azim: 122, turbidity: 8.0, rayleigh: 1.2, sunCol: 0xe6f0ff, fog: 0xaabac2, fogDen: 0.0064, water: 0x0d2d3a },
      { elev: 10, azim: 136, turbidity: 7.2, rayleigh: 2.5, sunCol: 0xffa66b, fog: 0xc2aba2, fogDen: 0.006, water: 0x0b2540 },
    ];
    const p = presets[(cfg.stage - 1) % presets.length];

    const skyU = this.sky.material.uniforms;
    skyU['turbidity'].value = p.turbidity;
    skyU['rayleigh'].value = p.rayleigh;
    skyU['mieCoefficient'].value = 0.0055;
    skyU['mieDirectionalG'].value = 0.82;

    const phi = THREE.MathUtils.degToRad(90 - p.elev);
    const theta = THREE.MathUtils.degToRad(p.azim);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    skyU['sunPosition'].value.copy(this.sunDir);

    this.sunLight.position.copy(this.sunDir).multiplyScalar(80);
    this.sunLight.color.setHex(p.sunCol);
    this.fog.color.setHex(p.fog);
    this.fog.density = p.fogDen;

    const wU = this.water.material.uniforms;
    wU['sunDirection'].value.copy(this.sunDir).normalize();
    wU['sunColor'].value.setHex(p.sunCol);
    wU['waterColor'].value.setHex(p.water);

    this.towerMat.color.setHex(cfg.bridgeAccentColor);

    if (pmrem) {
      const envScene = new THREE.Scene();
      const envSky = new Sky();
      envSky.scale.setScalar(100);
      const eu = envSky.material.uniforms;
      eu['turbidity'].value = p.turbidity;
      eu['rayleigh'].value = p.rayleigh;
      eu['mieCoefficient'].value = 0.0055;
      eu['mieDirectionalG'].value = 0.82;
      eu['sunPosition'].value.copy(this.sunDir);
      envScene.add(envSky);
      const rt = pmrem.fromScene(envScene, 0.02);
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = 0.85;
      return rt;
    }
    return null;
  }

  public update(dt: number): void {
    this.time += dt;
    this.water.material.uniforms['time'].value += dt * 0.52;

    this.firingLineMat.opacity = 0.55 + 0.25 * Math.sin(this.time * 4.0);
    this.guideRailMat.opacity = 0.28 + 0.14 * Math.sin(this.time * 3.0);

    const blink = Math.sin(this.time * 3.8) > 0.25 ? 2.4 : 0.25;
    for (let i = 0; i < this.roofBeacons.length; i++) {
      this.roofBeacons[i].color.setRGB(blink, 0.15, 0.15);
    }

    this.ambientMotes.position.y = Math.sin(this.time * 0.6) * 0.6;
    this.ambientMotes.position.x = Math.cos(this.time * 0.35) * 0.8;
  }
}
