import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { COLORS, DEFAULT_BRAND, type Brand, Person } from "./model";
import { horseBarrel, limbSkin, hoofShape } from "./horseGeometry";
import {
  advanceStride,
  broadcastTarget,
  GALLOP_OFFSETS,
  STRIDE,
  STANCE,
} from "./motion.mjs";
import { hoofCycle, hindCycle } from "./gait.mjs";
import {
  WORLD_PER_METRE,
  startPoint,
  lapLength,
  trackPoint,
  racePoint,
  laneCenter,
  laneSpacing,
} from "./course.mjs";
export type FrameState = {
  time: number;
  progress: number[];
  speeds: number[];
  running: boolean;
  finishes: (number | null)[];
  boosts?: number[];
};
export type CameraMode = "broadcast" | "follow" | "overview";
type HorseRig = {
  root: THREE.Group;
  body: THREE.Group;
  barrel: THREE.Mesh;
  muscles: THREE.Mesh[];
  legs: THREE.Group[];
  knees: THREE.Group[];
  hocks: (THREE.Group | null)[];
  hooves: THREE.Mesh[];
  cycle: number;
  blend: number;
  lean: number;
  speed: number;
  travelled: number;
  tail: THREE.Group;
  neck: THREE.Group;
  rider: THREE.Group;
  label: THREE.Sprite;
  boost: THREE.Group;
  head: THREE.Group;
};
const COATS = [
  0x985337, 0xcd995f, 0x594338, 0xcdbfa5, 0xa96848, 0x534e51, 0x7a5230,
  0xe0c088, 0x3f2e22, 0xb98a63, 0x6b4226, 0x8f7a5a,
];

export default function Scene3D({
  people,
  frame,
  cameraMode = "broadcast",
  focus = 0,
  showroom = false,
  cinematic = false,
  distance = 1000,
  brand = DEFAULT_BRAND,
  onError,
  tick,
}: {
  people: Person[];
  frame: MutableRefObject<FrameState>;
  cameraMode?: CameraMode;
  focus?: number;
  showroom?: boolean;
  /** Showroom only: horses lap the course while the camera cuts between shots. */
  cinematic?: boolean;
  distance?: number;
  /** The host's event name, logo and accent colour. */
  brand?: Brand;
  onError?: (message: string) => void;
  tick?: MutableRefObject<((now: number) => void) | null>;
}) {
  const host = useRef<HTMLDivElement>(null),
    cameraRef = useRef(cameraMode),
    focusRef = useRef(focus);
  const errorRef = useRef(onError);
  useEffect(() => {
    cameraRef.current = cameraMode;
    focusRef.current = focus;
    errorRef.current = onError;
  }, [cameraMode, focus, onError]);
  // Primitives, so the scene is only rebuilt when a value really changes.
  const brandName = brand.name,
    brandLogoUrl = brand.logo,
    brandColor = brand.color;
  const [error, setError] = useState("");
  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let alive = true,
      frameId = 0;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      const msg =
        "The browser could not start 3D. Turn on hardware acceleration and reload.";
      queueMicrotask(() => {
        if (alive) {
          setError(msg);
          errorRef.current?.(msg);
        }
      });
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);
    renderer.domElement.setAttribute(
      "aria-label",
      "3D racecourse: drag to look around, scroll to zoom",
    );
    const scene = new THREE.Scene();
    // Sky, fog and the far ground all meet in one horizon colour, so distant
    // scenery fades into the sky instead of ending at a hard edge.
    const HORIZON = "#cfeef5";
    const fog = new THREE.Fog(HORIZON, 110, 440);
    scene.fog = fog;
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    const materials: THREE.Material[] = [],
      textures: THREE.Texture[] = [],
      geometries: THREE.BufferGeometry[] = [];
    {
      // Painted 360-degree sky: vertical gradient plus soft clouds, drawn once
      // on a canvas and used as the scene background (no extra geometry).
      const c = document.createElement("canvas");
      c.width = 2048;
      c.height = 1024;
      const ctx = c.getContext("2d")!;
      const gradient = ctx.createLinearGradient(0, 0, 0, 512);
      gradient.addColorStop(0, "#3f9fe6");
      gradient.addColorStop(0.6, "#6fc1ef");
      gradient.addColorStop(0.93, "#a9def5");
      gradient.addColorStop(1, HORIZON);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 2048, 512);
      ctx.fillStyle = HORIZON;
      ctx.fillRect(0, 512, 2048, 512);
      const puff = (
        x: number,
        y: number,
        rx: number,
        ry: number,
        a: number,
      ) => {
        for (const dx of [-2048, 0, 2048]) {
          ctx.save();
          ctx.translate(x + dx, y);
          ctx.scale(rx, ry);
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
          g.addColorStop(0, `rgba(255,255,255,${a})`);
          g.addColorStop(0.55, `rgba(255,255,255,${a * 0.82})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, 1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      };
      for (let i = 0; i < 18; i++) {
        const x = (i * 397) % 2048,
          y = 330 + ((i * 53) % 150),
          size = 46 + ((i * 29) % 44);
        puff(x, y + size * 0.16, size * 1.5, size * 0.3, 0.95);
        puff(x - size * 0.55, y, size * 0.6, size * 0.42, 0.95);
        puff(x + size * 0.1, y - size * 0.2, size * 0.72, size * 0.55, 0.95);
        puff(x + size * 0.75, y + size * 0.02, size * 0.55, size * 0.38, 0.95);
      }
      const sky = new THREE.CanvasTexture(c);
      sky.colorSpace = THREE.SRGBColorSpace;
      sky.mapping = THREE.EquirectangularReflectionMapping;
      textures.push(sky);
      scene.background = sky;
    }
    const materialCache = new Map<string, THREE.MeshStandardMaterial>();
    const tintable = new Set<THREE.Material>();
    const mat = (color: THREE.ColorRepresentation, roughness = 0.54) => {
      const key = new THREE.Color(color).getHexString() + ":" + roughness;
      const cached = materialCache.get(key);
      if (cached) return cached;
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0.02,
      });
      materials.push(m);
      materialCache.set(key, m);
      tintable.add(m);
      return m;
    };
    const geometry = <T extends THREE.BufferGeometry>(g: T) => {
      geometries.push(g);
      return g;
    };
    const sphere = geometry(new THREE.SphereGeometry(1, 16, 12)),
      // Large horse and rider volumes get a denser sphere so stretched
      // ellipsoids keep a round silhouette; still one shared geometry.
      sphereHi = geometry(new THREE.SphereGeometry(1, 22, 16)),
      // Tiny details (eyes, buttons, flowers, the crowd) are a few pixels on
      // screen; a coarse sphere keeps the frame's triangle count in budget.
      sphereLo = geometry(new THREE.SphereGeometry(1, 10, 7)),
      box = geometry(new RoundedBoxGeometry(1, 1, 1, 2, 0.08)),
      cylinder = geometry(new THREE.CylinderGeometry(1, 1, 1, 12)),
      cone = geometry(new THREE.ConeGeometry(1, 1, 6));
    // Every horse is ~100 parts. Drawing each part as its own Mesh costs
    // horses x 100 x 2 (shadow pass) draw calls, so parts are pooled across
    // horses into one InstancedMesh per (geometry, material slot) instead.
    type PoolBatch = {
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
      proxies: THREE.Object3D[];
      colors: THREE.Color[];
      mesh?: THREE.InstancedMesh;
    };
    const WHITE = new THREE.Color("#ffffff");
    const poolBatches = new Map<string, PoolBatch>();
    const whiteSlots = new Map<number, THREE.MeshStandardMaterial>();
    const whiteSlot = (roughness: number) => {
      let m = whiteSlots.get(roughness);
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: "#ffffff",
          roughness,
          metalness: 0.02,
        });
        materials.push(m);
        whiteSlots.set(roughness, m);
      }
      return m;
    };
    const sharedGeometries = new Map<string, THREE.BufferGeometry>();
    const shared = (key: string, build: () => THREE.BufferGeometry) => {
      let g = sharedGeometries.get(key);
      if (!g) {
        g = geometry(build());
        sharedGeometries.set(key, g);
      }
      return g;
    };
    let pooling = false;
    const make = (
      g: THREE.BufferGeometry,
      material: THREE.Material,
      parent: THREE.Object3D,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
    ) => {
      let small = false;
      if (g === sphere) {
        const size = Math.max(sx, sy, sz);
        if (pooling && size >= 0.4) g = sphereHi;
        else if (size < (pooling ? 0.13 : 0.5)) {
          g = sphereLo;
          small = true;
        }
      }
      if (pooling && !(material as THREE.MeshStandardMaterial).map) {
        // Horse parts render through a shared InstancedMesh; this node is only
        // the joint that carries the part's transform.
        const proxy = new THREE.Object3D();
        proxy.position.set(x, y, z);
        proxy.scale.set(sx, sy, sz);
        parent.add(proxy);
        const tinted = tintable.has(material);
        const slot = tinted
          ? whiteSlot((material as THREE.MeshStandardMaterial).roughness)
          : material;
        const key = g.uuid + slot.uuid;
        let batch = poolBatches.get(key);
        if (!batch) {
          batch = { geometry: g, material: slot, proxies: [], colors: [] };
          poolBatches.set(key, batch);
        }
        batch.proxies.push(proxy);
        proxy.userData.slot = [batch, batch.proxies.length - 1];
        batch.colors.push(
          tinted ? (material as THREE.MeshStandardMaterial).color : WHITE,
        );
        return proxy as unknown as THREE.Mesh;
      }
      const mesh = new THREE.Mesh(g, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      // Small scenery details never cast a visible shadow.
      mesh.castShadow = !small;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const wood = mat("#725344"),
      cream = mat("#fff2d3"),
      dark = mat("#292e2b"),
      leather = mat("#4a3027"),
      gold = mat("#ffce43", 0.28);
    scene.add(new THREE.HemisphereLight("#d9f6ff", "#846844", 2.1));
    const sun = new THREE.DirectionalLight("#ffe5b3", 3.2);
    sun.position.set(-25, 55, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 38;
    sun.shadow.camera.bottom = -38;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    scene.add(sun.target);
    {
      // Round lawn reaching past the fog, with mowing stripes, so no camera
      // angle ever shows the edge of the world.
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 8;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#6fb84f";
      ctx.fillRect(0, 0, 32, 8);
      ctx.fillStyle = "#7ac558";
      ctx.fillRect(32, 0, 32, 8);
      const stripes = new THREE.CanvasTexture(c);
      stripes.colorSpace = THREE.SRGBColorSpace;
      stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
      stripes.repeat.set(120, 120);
      stripes.anisotropy = renderer.capabilities.getMaxAnisotropy();
      textures.push(stripes);
      const lawn = new THREE.MeshStandardMaterial({
        map: stripes,
        roughness: 0.9,
        metalness: 0.02,
      });
      materials.push(lawn);
      const ground = make(
        geometry(new THREE.CircleGeometry(720, 72)),
        lawn,
        scene,
        60,
        -0.1,
        0,
        1,
        1,
        1,
      );
      ground.rotation.x = -Math.PI / 2;
      ground.castShadow = false;
    }
    // Continuous oval ribbon, using the normal of a centerline for parallel borders.
    const ribbon = (
      inner: number,
      outer: number,
      material: THREE.Material,
      y = 0.115,
      tones?: string[],
    ) => {
      const vertices: number[] = [],
        colors: number[] = [],
        indices: number[] = [];
      const steps = tones ? tones.length : 2;
      const shades = tones?.map((tone) => new THREE.Color(tone));
      for (let i = 0; i <= 256; i++) {
        const p = trackPoint((lapLength(28) * i) / 256, 28);
        for (let k = 0; k < steps; k++) {
          const radius = inner + ((outer - inner) * k) / (steps - 1);
          vertices.push(
            p.x + Math.sin(p.yaw) * (radius - 28),
            y,
            p.z + Math.cos(p.yaw) * (radius - 28),
          );
          if (shades) {
            // Faint alternating bands read as freshly harrowed sand.
            const rake = i % 2 ? 1 : 0.972;
            colors.push(
              shades[k].r * rake,
              shades[k].g * rake,
              shades[k].b * rake,
            );
          }
          if (i < 256 && k < steps - 1) {
            const a = i * steps + k,
              b = a + steps;
            indices.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      }
      const g = geometry(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
      if (shades)
        g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      make(g, material, scene, 0, 0, 0, 1, 1, 1).castShadow = false;
    };
    // The racing line near the inner rail is darker and more worn than the
    // outside of the track.
    const trackSand = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.02,
    });
    materials.push(trackSand);
    ribbon(17.3, 38.7, trackSand, 0.115, [
      "#d39d62",
      "#dca86c",
      "#e3b074",
      "#e7b77c",
      "#ecc189",
      "#e9bb82",
    ]);
    for (const i of [0, 6])
      ribbon(17.5 + i * 3.5 - 0.035, 17.5 + i * 3.5 + 0.035, cream, 0.13);
    for (let z = 0; z < 28; z++)
      for (let x = 0; x < 2; x++)
        make(
          box,
          (z + x) % 2 ? cream : dark,
          scene,
          60 + x * 0.45,
          0.145,
          17.75 + z * 0.75,
          0.45,
          0.025,
          0.75,
        );
    const textTexture = (
      text: string,
      color = "#fff3d2",
      bg = "#173f3c",
      width = 768,
    ) => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, 128);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 58px Arial, sans-serif";
      ctx.fillText(text, width / 2, 68, width - 32);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      textures.push(t);
      return t;
    };
    const sign = (
      text: string,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      rotation = 0,
    ) => {
      const m = new THREE.MeshStandardMaterial({
        map: textTexture(text),
        roughness: 0.8,
        side: THREE.DoubleSide,
      });
      materials.push(m);
      const s = make(
        geometry(new THREE.PlaneGeometry(width, height)),
        m,
        scene,
        x,
        y,
        z,
        1,
        1,
        1,
      );
      s.rotation.y = rotation;
      return s;
    };
    make(box, wood, scene, 60, 4.8, 16.6, 0.5, 9.6, 0.5);
    make(box, wood, scene, 60, 4.8, 39.3, 0.5, 9.6, 0.5);
    // Host branding: the event's own logo is drawn into a few shared sign
    // canvases (finish gantry, grandstand boards). Text is painted at once and
    // the logo is added when the image has loaded.
    const BRAND_PURPLE = brandColor;
    const brandLogo = new Image();
    if (brandLogoUrl) brandLogo.src = brandLogoUrl;
    const brandBoard = (text: string, width: number, height: number) => {
      const c = document.createElement("canvas");
      c.height = 192;
      c.width = Math.round((192 * width) / height);
      const ctx = c.getContext("2d")!;
      const texture = new THREE.CanvasTexture(c);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      textures.push(texture);
      const paint = () => {
        ctx.fillStyle = "#fffaf0";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = BRAND_PURPLE;
        ctx.fillRect(0, 0, c.width, 10);
        ctx.fillRect(0, c.height - 10, c.width, 10);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "900 92px Arial, sans-serif";
        ctx.fillText(text, c.width / 2, 100, c.width * 0.5);
        if (brandLogo.complete && brandLogo.naturalWidth) {
          const h = 132,
            w = (h * brandLogo.naturalWidth) / brandLogo.naturalHeight;
          ctx.drawImage(brandLogo, 48, (c.height - h) / 2, w, h);
          ctx.drawImage(brandLogo, c.width - 48 - w, (c.height - h) / 2, w, h);
        }
        texture.needsUpdate = true;
      };
      paint();
      if (brandLogoUrl && !brandLogo.complete)
        brandLogo.addEventListener("load", () => alive && paint());
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.8,
        side: THREE.FrontSide,
      });
      materials.push(material);
      return {
        material,
        geometry: geometry(new THREE.PlaneGeometry(width, height)),
      };
    };
    make(box, mat(BRAND_PURPLE), scene, 60, 9.3, 28, 0.6, 2, 23.2);
    {
      const board = brandBoard("FINISH", 21, 1.7);
      for (const side of [-1, 1]) {
        const face = make(
          board.geometry,
          board.material,
          scene,
          60 + side * 0.34,
          9.3,
          28,
          1,
          1,
          1,
        );
        face.rotation.y = (side * Math.PI) / 2;
        face.castShadow = false;
      }
    }
    const standBoard = brandBoard(brandName.toUpperCase(), 20, 1.7);
    for (const radius of [16.5, 39.5]) {
      const length = lapLength(radius),
        segments = Math.ceil(length / 3);
      for (let i = 0; i < segments; i++) {
        const p = trackPoint((length * i) / segments, radius),
          q = trackPoint((length * (i + 1)) / segments, radius);
        make(box, cream, scene, p.x, 0.95, p.z, 0.16, 1.9, 0.16);
        for (const y of [0.6, 1.4]) {
          const rail = make(
            box,
            cream,
            scene,
            (p.x + q.x) / 2,
            y,
            (p.z + q.z) / 2,
            Math.hypot(q.x - p.x, q.z - p.z) + 0.08,
            0.12,
            0.12,
          );
          rail.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x);
        }
      }
    }
    // Grandstands, fabric canopies, trackside signs, trees, and distant hills are real meshes.
    // Grandstands ring the whole course: both straights and both turns. Each
    // stand is built in its own frame (front row at local z = 0, rows stepping
    // back and up) and turned to face the track.
    const standRoof = mat("#dc876b");
    const stand = (
      px: number,
      pz: number,
      nx: number,
      nz: number,
      roofed = false,
    ) => {
      const frame = new THREE.Group();
      frame.position.set(px, 0, pz);
      frame.rotation.y = Math.atan2(-nx, -nz);
      scene.add(frame);
      for (let row = 0; row < 4; row++)
        make(
          box,
          wood,
          frame,
          0,
          0.4 + row * 0.55,
          -row * 1.2,
          23,
          0.7 + row * 0.6,
          1.2,
        );
      // Only the far (north) stands carry a canopy: the broadcast camera looks
      // over the others from behind, where a roof would block the track.
      if (roofed) {
        make(box, standRoof, frame, 0, 6.4, -1.8, 25, 0.24, 7);
        for (const dx of [-11.5, 11.5])
          make(box, cream, frame, dx, 3, -2, 0.22, 6, 0.22);
      }
      for (let j = 0; j < 38; j++) {
        const dx = -10 + (j % 10) * 2.1,
          row = Math.floor(j / 10);
        make(
          sphere,
          mat(COLORS[j % 6]),
          frame,
          dx,
          1.4 + row * 0.7,
          -row * 1.2,
          0.3,
          0.48,
          0.3,
        );
        make(
          sphere,
          cream,
          frame,
          dx,
          2 + row * 0.7,
          -row * 1.2,
          0.24,
          0.25,
          0.24,
        );
      }
      make(box, cream, frame, 0, 1.55, 3.24, 20, 1.7, 0.08);
      make(
        standBoard.geometry,
        standBoard.material,
        frame,
        0,
        1.55,
        3.3,
        1,
        1,
        1,
      ).castShadow = false;
    };
    for (const x of [26, 62, 98])
      for (const side of [-1, 1]) stand(x, side * 46, 0, side, side < 0);
    for (const [cx, dir] of [
      [20, -1],
      [100, 1],
    ])
      for (const deg of [-50, 0, 50]) {
        const a = (deg * Math.PI) / 180,
          nx = dir * Math.cos(a),
          nz = Math.sin(a);
        stand(cx + nx * 46, nz * 46, nx, nz);
      }
    const leaf = mat("#37a75d"),
      leafLight = mat("#84d152"),
      hill = mat("#64b88a");
    for (let i = 0; i < 36; i++) {
      const x = -40 + ((i * 37) % 230),
        z = (i % 2 ? -1 : 1) * (60 + ((i * 11) % 30));
      make(cylinder, wood, scene, x, 1.4, z, 0.28, 2.8, 0.28);
      make(sphere, i % 3 ? leaf : leafLight, scene, x, 4, z, 2.2, 3, 2.2);
    }
    // Rolling hills: the original northern range, plus two rings right round
    // the course so every camera heading has a horizon. They never cast
    // shadows and the fog tints the far ring for depth.
    const backdrop = (mesh: THREE.Mesh) => {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    };
    for (let i = 0; i < 12; i++)
      backdrop(
        make(
          sphereHi,
          hill,
          scene,
          i * 27 - 80,
          -1,
          -78 - (i % 3) * 14,
          22,
          13 + (i % 4) * 4,
          16,
        ),
      );
    const hillFar = mat("#8cc9ad");
    for (let i = 0; i < 40; i++) {
      const far = i % 2 === 1,
        a = (i / 40) * Math.PI * 2 + 0.31;
      backdrop(
        make(
          sphereHi,
          far ? hillFar : hill,
          scene,
          60 + Math.cos(a) * (far ? 340 : 255),
          -2,
          Math.sin(a) * (far ? 260 : 175),
          40 + ((i * 5) % 4) * 9,
          (far ? 30 : 17) + ((i * 7) % 5) * 4,
          34,
        ),
      );
    }
    const red = mat("#ed695c"),
      blue = mat("#56addb"),
      pink = mat("#fa9bcc");
    const hedge = mat("#48a95d"),
      paleStone = mat("#ffe6ad");
    for (let i = 0; i < 160; i++)
      for (const radius of [17, 39]) {
        const p = trackPoint((lapLength(radius) * i) / 160, radius);
        const curb = make(
          box,
          i % 2 ? cream : red,
          scene,
          p.x,
          0.21,
          p.z,
          lapLength(radius) / 160 + 0.03,
          0.25,
          0.5,
        );
        curb.rotation.y = p.yaw;
      }
    for (let i = 0; i < 50; i++) {
      const p = trackPoint((lapLength(44) * i) / 50, 44);
      make(sphere, hedge, scene, p.x, 0.68, p.z, 1.1, 0.9, 1.1);
      for (let j = 0; j < 5; j++) {
        const a = (j * Math.PI * 2) / 5;
        make(
          sphere,
          i % 2 ? pink : cream,
          scene,
          p.x + Math.cos(a) * 0.35,
          1.25,
          p.z + Math.sin(a) * 0.35,
          0.22,
          0.12,
          0.22,
        );
      }
    }
    const balloons: THREE.Group[] = [];
    for (const x of [5, 40, 78, 119])
      for (const side of [-1, 1]) {
        make(cylinder, cream, scene, x, 3.3, side * 42, 0.15, 6.6, 0.15);
        make(sphere, gold, scene, x, 6.7, side * 42, 0.35, 0.35, 0.35);
        const cluster = new THREE.Group();
        cluster.position.set(x, 8.2, side * 43.5);
        scene.add(cluster);
        balloons.push(cluster);
        for (let j = 0; j < 3; j++) {
          const bx = (j - 1) * 0.85,
            by = (j % 2) * 0.7;
          make(
            sphere,
            [red, blue, gold][j],
            cluster,
            bx,
            by,
            0,
            0.65,
            0.85,
            0.65,
          );
          make(
            cone,
            [red, blue, gold][j],
            cluster,
            bx,
            by - 0.84,
            0,
            0.13,
            0.19,
            0.13,
          );
          make(
            cylinder,
            cream,
            cluster,
            bx * 0.5,
            by - 1.6,
            0,
            0.016,
            1.9,
            0.016,
          );
        }
      }
    for (const x of [12, 49, 87, 132]) {
      const color = x % 2 ? blue : red;
      make(box, paleStone, scene, x, 0.2, 57, 12, 0.5, 9);
      for (const dx of [-4.3, 4.3])
        for (const dz of [-3, 3])
          make(cylinder, cream, scene, x + dx, 2.1, 57 + dz, 0.18, 4.2, 0.18);
      make(
        geometry(new THREE.ConeGeometry(6.3, 3.3, 8)),
        color,
        scene,
        x,
        5.45,
        57,
        1,
        1,
        0.8,
      );
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        make(
          sphere,
          j % 2 ? cream : color,
          scene,
          x + Math.sin(a) * 5.3,
          3.85,
          57 + Math.cos(a) * 4.25,
          0.7,
          0.38,
          0.65,
        );
      }
      make(sphere, gold, scene, x, 7.35, 57, 0.34, 0.34, 0.34);
      make(box, color, scene, x, 1.25, 55, 6, 1.4, 0.8);
      sign("PONY PARK  ★", x, 2.65, 53.95, 5.2, 1);
    }
    {
      // Infield centrepiece: a golden horseshoe holding the event's roundel,
      // on a stepped plinth ringed with clipped bushes and flowers.
      const monument = new THREE.Group();
      monument.position.set(60, 0, 0);
      monument.scale.setScalar(1.45);
      scene.add(monument);
      const cx = 0,
        plinth = mat(new THREE.Color(brandColor).multiplyScalar(0.55)),
        oldGold = mat("#b98a1e", 0.4),
        yellow = mat("#f6d544");
      const round = geometry(new THREE.CylinderGeometry(1, 1, 1, 48));
      make(round, hedge, monument, cx, 0.3, 0, 9.8, 0.6, 9.8);
      make(round, plinth, monument, cx, 0.95, 0, 6.5, 1.9, 6.5);
      make(round, gold, monument, cx, 1.98, 0, 6.75, 0.24, 6.75);
      make(round, plinth, monument, cx, 2.2, 0, 6, 0.3, 6);
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2,
          x = cx + Math.cos(a) * 8.15,
          z = Math.sin(a) * 8.15;
        if (i % 4 === 0)
          make(
            sphere,
            i % 8 ? leafLight : leaf,
            monument,
            x,
            1.05,
            z,
            1.2,
            1.1,
            1.2,
          );
        else
          for (let j = 0; j < 3; j++)
            make(
              sphere,
              (i + j) % 3 ? cream : yellow,
              monument,
              x + Math.cos(j * 2.1 + i) * 0.42,
              0.72 + (j % 2) * 0.1,
              z + Math.sin(j * 2.1 + i) * 0.42,
              0.34,
              0.22,
              0.34,
            );
      }
      const shoeY = 6.5,
        shoeR = 4.6;
      for (const side of [-1, 1]) {
        make(round, plinth, monument, cx + side * 3.25, 2.75, 0, 1.7, 0.9, 1.7);
        make(
          round,
          gold,
          monument,
          cx + side * 3.25,
          3.25,
          0,
          1.82,
          0.14,
          1.82,
        );
      }
      const shoe = make(
        geometry(
          new THREE.TorusGeometry(shoeR, 0.9, 16, 64, (Math.PI * 5) / 3),
        ),
        gold,
        monument,
        cx,
        shoeY,
        0,
        1,
        1,
        0.55,
      );
      shoe.rotation.z = (Math.PI * 2) / 3;
      for (const side of [-1, 1]) {
        // Heel calks cap the two open ends at the top.
        const calk = make(
          box,
          gold,
          monument,
          cx + side * shoeR * 0.5,
          shoeY + shoeR * 0.866,
          0,
          2.1,
          1.5,
          1.2,
        );
        calk.rotation.z = (-side * Math.PI) / 6;
        // Nail slots along each arm, on both faces.
        for (const deg of [-28, 0, 28])
          for (const face of [-1, 1]) {
            const a = ((side > 0 ? deg : 180 - deg) * Math.PI) / 180;
            const slot = make(
              box,
              oldGold,
              monument,
              cx + Math.cos(a) * shoeR,
              shoeY + Math.sin(a) * shoeR,
              face * 0.47,
              0.34,
              1,
              0.1,
            );
            slot.rotation.z = a;
          }
        make(box, gold, monument, cx + side * 1.3, 9.7, 0, 0.12, 0.7, 0.12);
      }
      make(box, gold, monument, cx, 10.05, 0, 4.3, 0.2, 0.2);
      const rim = make(round, gold, monument, cx, 6.3, 0, 3.35, 0.42, 3.35);
      rim.rotation.x = Math.PI / 2;
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      const ctx = c.getContext("2d")!;
      const roundel = new THREE.CanvasTexture(c);
      roundel.colorSpace = THREE.SRGBColorSpace;
      roundel.anisotropy = renderer.capabilities.getMaxAnisotropy();
      textures.push(roundel);
      const paint = () => {
        ctx.fillStyle = BRAND_PURPLE;
        ctx.fillRect(0, 0, 512, 512);
        ctx.fillStyle = "#fffaf0";
        ctx.beginPath();
        ctx.arc(256, 256, 226, 0, Math.PI * 2);
        ctx.fill();
        if (brandLogo.complete && brandLogo.naturalWidth) {
          const fit = Math.min(
              380 / brandLogo.naturalWidth,
              300 / brandLogo.naturalHeight,
            ),
            w = brandLogo.naturalWidth * fit,
            h = brandLogo.naturalHeight * fit;
          ctx.drawImage(brandLogo, 256 - w / 2, 256 - h / 2, w, h);
        } else {
          // No logo yet: a lucky star keeps the monument from looking empty.
          ctx.fillStyle = "#eebf64";
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const r = i % 2 ? 62 : 150,
              a = (i * Math.PI) / 5 - Math.PI / 2;
            ctx.lineTo(256 + Math.cos(a) * r, 262 + Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
        }
        roundel.needsUpdate = true;
      };
      paint();
      if (brandLogoUrl && !brandLogo.complete)
        brandLogo.addEventListener("load", () => alive && paint());
      const roundelMat = new THREE.MeshStandardMaterial({
        map: roundel,
        roughness: 0.6,
      });
      materials.push(roundelMat);
      const disc = geometry(new THREE.CircleGeometry(3.08, 48));
      for (const face of [-1, 1]) {
        const plate = make(
          disc,
          roundelMat,
          monument,
          cx,
          6.3,
          face * 0.22,
          1,
          1,
          1,
        );
        if (face < 0) plate.rotation.y = Math.PI;
        plate.castShadow = false;
      }
    }
    const village = new THREE.Group();
    village.position.set(62, 0, -80);
    scene.add(village);
    make(box, cream, village, 0, 4, 0, 24, 8, 9);
    for (const x of [-11, -5, 5, 11]) {
      make(cylinder, paleStone, village, x, 5.8, 0, 2.3, 11.6, 2.3);
      make(
        geometry(new THREE.ConeGeometry(3, 4, 12)),
        x < 0 ? red : blue,
        village,
        x,
        13.1,
        0,
        1,
        1,
        1,
      );
      make(sphere, gold, village, x, 15.2, 0, 0.38, 0.38, 0.38);
      for (let y = 3; y < 10; y += 3)
        make(box, blue, village, x, y, 2.29, 0.7, 1.3, 0.1);
    }
    make(box, leather, village, 0, 2, 4.58, 3, 4, 0.15);
    const windmills: THREE.Group[] = [];
    for (const x of [4, 135]) {
      make(cylinder, cream, scene, x, 4, -62, 2.3, 8, 2.3);
      make(cone, red, scene, x, 9, -62, 3.2, 3, 3.2);
      const sails = new THREE.Group();
      sails.position.set(x, 7, -59.6);
      scene.add(sails);
      windmills.push(sails);
      make(sphere, gold, sails, 0, 0, 0, 0.45, 0.45, 0.3);
      for (let j = 0; j < 2; j++) {
        const arm = make(box, paleStone, sails, 0, 0, 0, 0.6, 9, 0.18);
        arm.rotation.z = (j * Math.PI) / 2;
      }
    }
    for (const marker of [0.25, 0.5, 0.75]) {
      const p = trackPoint(
        40 - distance * WORLD_PER_METRE + marker * distance * WORLD_PER_METRE,
        42,
      );
      make(cylinder, cream, scene, p.x, 1.7, p.z, 0.1, 3.4, 0.1);
      sign(`${distance - marker * distance} m`, p.x, 3.4, p.z, 3, 1, p.yaw);
    }
    const flags = new THREE.Group();
    scene.add(flags);
    for (let i = 0; i < 26; i++) {
      const flag = make(
        geometry(new THREE.ConeGeometry(0.42, 0.8, 3)),
        mat(COLORS[i % 6]),
        flags,
        i * 5 - 4,
        4.8,
        -40.5,
        1,
        1,
        0.1,
      );
      flag.rotation.z = Math.PI;
    }
    // Mobile barrier, modeled in its own coordinate frame; stall count and
    // spacing track the actual field so it lines up with the lanes horses run in.
    const barrier = new THREE.Group(),
      doors: { hinge: THREE.Group; side: number }[] = [];
    const stallCount = people.length,
      stallSpacing = laneSpacing(stallCount),
      stallCenter = laneCenter(stallCount);
    const start = startPoint(distance);
    barrier.position.set(start.x, 0, start.z);
    barrier.rotation.y = start.yaw;
    if (!showroom) scene.add(barrier);
    const steel = mat("#b9d3d9", 0.3),
      padding = mat("#087e78"),
      rubber = mat("#263332");
    const beam = (
      parent: THREE.Object3D,
      from: THREE.Vector3,
      to: THREE.Vector3,
      r = 0.055,
    ) => {
      const delta = to.clone().sub(from);
      const m = make(
        cylinder,
        steel,
        parent,
        (from.x + to.x) / 2,
        (from.y + to.y) / 2,
        (from.z + to.z) / 2,
        r,
        delta.length(),
        r,
      );
      m.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        delta.normalize(),
      );
      return m;
    };
    for (let i = 0; i <= stallCount; i++) {
      const z = (i - stallCenter - 0.5) * stallSpacing;
      for (const x of [0.35, -5.8])
        make(box, steel, barrier, x, 3.1, z, 0.16, 6.2, 0.16);
      make(box, padding, barrier, -2.7, 1.6, z, 6, 0.95, 0.15);
      for (const y of [2.4, 3.7, 5.7])
        make(
          box,
          y === 3.7 ? padding : steel,
          barrier,
          -2.7,
          y,
          z,
          6.3,
          0.13,
          0.13,
        );
      beam(
        barrier,
        new THREE.Vector3(-5.8, 4.1, z),
        new THREE.Vector3(0.35, 6.2, z),
      );
    }
    for (const x of [0.35, -5.8])
      for (const y of [5.7, 6.8])
        make(box, steel, barrier, x, y, 0, 0.18, 0.16, 22);
    for (let i = 0; i < stallCount; i++) {
      const z = (i - stallCenter) * stallSpacing;
      for (const x of [0.35, -5.8]) {
        beam(
          barrier,
          new THREE.Vector3(x, 5.7, z - 1.75),
          new THREE.Vector3(x, 6.8, z + 1.75),
        );
        beam(
          barrier,
          new THREE.Vector3(x, 6.8, z - 1.75),
          new THREE.Vector3(x, 5.7, z + 1.75),
        );
      }
      const nm = new THREE.MeshStandardMaterial({
        map: textTexture(String(i + 1), "#fff5df", "#087e78", 128),
      });
      materials.push(nm);
      const number = make(
        geometry(new THREE.PlaneGeometry(0.85, 0.85)),
        nm,
        barrier,
        0.46,
        5.2,
        z,
        1,
        1,
        1,
      );
      number.rotation.y = Math.PI / 2;
      number.castShadow = false;
      for (const side of [-1, 1]) {
        const hinge = new THREE.Group();
        hinge.position.set(0.36, 0, z + side * 1.62);
        barrier.add(hinge);
        doors.push({ hinge, side });
        const center = -side * 0.78;
        make(box, padding, hinge, 0, 1.8, center, 0.13, 1.1, 1.52);
        for (const y of [0.7, 2.4, 3.8])
          make(box, steel, hinge, 0, y, center, 0.14, 0.12, 1.55);
        for (let j = 0; j < 4; j++)
          make(
            box,
            steel,
            hinge,
            0,
            3.1,
            -side * (0.15 + j * 0.43),
            0.09,
            1.4,
            0.065,
          );
        make(box, gold, hinge, 0.1, 2.2, -side * 1.5, 0.12, 0.24, 0.12);
      }
      // Closed rear loading gate.
      make(box, padding, barrier, -5.85, 1.7, z, 0.13, 1.4, 3.2);
      for (const dz of [-1.1, 0, 1.1])
        make(box, steel, barrier, -5.86, 3, z + dz, 0.1, 1.5, 0.08);
    }
    for (const x of [-4.8, -0.5])
      for (const z of [-11, 11]) {
        const tire = make(
          cylinder,
          rubber,
          barrier,
          x,
          0.6,
          z,
          0.65,
          0.42,
          0.65,
        );
        tire.rotation.x = Math.PI / 2;
        const hub = make(cylinder, steel, barrier, x, 0.6, z, 0.28, 0.45, 0.28);
        hub.rotation.x = Math.PI / 2;
      }
    const beacon = make(sphere, red, barrier, 0.35, 7.2, 0, 0.22, 0.22, 0.22);
    // Batch identical static meshes to keep the course affordable on integrated GPUs.
    scene.updateMatrixWorld(true);
    const staticBatches = new Map<string, THREE.Mesh[]>();
    scene.traverse((object) => {
      if (
        !(object instanceof THREE.Mesh) ||
        object.parent === barrier ||
        doors.some((d) => object.parent === d.hinge) ||
        object.parent === flags ||
        balloons.includes(object.parent as THREE.Group) ||
        windmills.includes(object.parent as THREE.Group) ||
        Array.isArray(object.material)
      )
        return;
      const key =
        object.geometry.uuid +
        object.material.uuid +
        (object.castShadow ? "c" : "") +
        (object.receiveShadow ? "r" : "");
      const list = staticBatches.get(key) || [];
      list.push(object);
      staticBatches.set(key, list);
    });
    for (const meshes of staticBatches.values()) {
      if (meshes.length < 3) continue;
      const batch = new THREE.InstancedMesh(
        meshes[0].geometry,
        meshes[0].material,
        meshes.length,
      );
      meshes.forEach((mesh, i) => {
        batch.setMatrixAt(i, mesh.matrixWorld);
        mesh.removeFromParent();
      });
      batch.castShadow = meshes[0].castShadow;
      batch.receiveShadow = meshes[0].receiveShadow;
      batch.computeBoundingSphere();
      scene.add(batch);
    }
    // The start gate slides away as one group, so its ~40 parts per stall are
    // batched inside the group's own frame rather than in world space.
    {
      const gateBatches = new Map<string, THREE.Mesh[]>();
      for (const object of [...barrier.children]) {
        if (
          !(object instanceof THREE.Mesh) ||
          object === beacon ||
          Array.isArray(object.material)
        )
          continue;
        const key =
          object.geometry.uuid +
          object.material.uuid +
          (object.castShadow ? "c" : "");
        const list = gateBatches.get(key) || [];
        list.push(object);
        gateBatches.set(key, list);
      }
      for (const meshes of gateBatches.values()) {
        if (meshes.length < 3) continue;
        const batch = new THREE.InstancedMesh(
          meshes[0].geometry,
          meshes[0].material,
          meshes.length,
        );
        meshes.forEach((mesh, i) => {
          mesh.updateMatrix();
          batch.setMatrixAt(i, mesh.matrix);
          mesh.removeFromParent();
        });
        batch.castShadow = meshes[0].castShadow;
        batch.receiveShadow = meshes[0].receiveShadow;
        batch.frustumCulled = false;
        barrier.add(batch);
      }
    }
    // The stall doors swing on hinges for a fifth of a second and are still
    // for the rest of the race, so their ~500 parts are instanced too and the
    // instance matrices are only rewritten while the doors actually move.
    const doorBatches: {
      mesh: THREE.InstancedMesh;
      items: { hinge: THREE.Group; local: THREE.Matrix4 }[];
    }[] = [];
    {
      const groups = new Map<
        string,
        {
          sample: THREE.Mesh;
          items: { hinge: THREE.Group; local: THREE.Matrix4 }[];
        }
      >();
      for (const { hinge } of doors)
        for (const object of [...hinge.children]) {
          if (!(object instanceof THREE.Mesh) || Array.isArray(object.material))
            continue;
          object.updateMatrix();
          const key = object.geometry.uuid + object.material.uuid;
          const group = groups.get(key) || {
            sample: object,
            items: [] as { hinge: THREE.Group; local: THREE.Matrix4 }[],
          };
          group.items.push({ hinge, local: object.matrix.clone() });
          groups.set(key, group);
          object.removeFromParent();
        }
      for (const { sample, items } of groups.values()) {
        const mesh = new THREE.InstancedMesh(
          sample.geometry,
          sample.material,
          items.length,
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        barrier.add(mesh);
        doorBatches.push({ mesh, items });
      }
    }
    const doorMatrix = new THREE.Matrix4();
    const syncDoors = () => {
      for (const { mesh, items } of doorBatches) {
        items.forEach(({ hinge, local }, i) => {
          hinge.updateMatrix();
          mesh.setMatrixAt(i, doorMatrix.multiplyMatrices(hinge.matrix, local));
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
    syncDoors();
    let doorRelease = 0;
    const boostMat = new THREE.MeshBasicMaterial({
      color: "#ffe883",
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    materials.push(boostMat);
    const createHorse = (person: Person, lane: number): HorseRig => {
      pooling = true;
      const root = new THREE.Group(),
        body = new THREE.Group();
      root.add(body);
      scene.add(root);
      const coat = mat(COATS[lane % COATS.length]),
        lightCoat = mat(
          new THREE.Color(COATS[lane % COATS.length]).multiplyScalar(1.07),
        ),
        maneMat = mat(lane % 4 === 3 ? "#ece5cf" : "#3e2c27"),
        silk = mat(COLORS[lane % COLORS.length]);
      const barrel = make(
        shared("barrel", horseBarrel),
        coat,
        body,
        0,
        0,
        0,
        1,
        1,
        1,
      );
      // Withers and chest transition into the neck without separate oversized blobs.
      const withers = make(sphere, coat, body, 0.62, 2.58, 0, 0.58, 0.36, 0.43);
      withers.rotation.z = -0.22;
      make(sphere, coat, body, 0.95, 2.0, 0, 0.48, 0.56, 0.46);
      const neck = new THREE.Group();
      neck.position.set(0.7, 2.25, 0);
      body.add(neck);
      const n = make(sphere, coat, neck, 0.37, 0.68, 0, 0.48, 0.92, 0.44);
      n.rotation.z = -0.45;
      make(sphere, coat, neck, 0.77, 1.28, 0, 0.55, 0.53, 0.42);
      make(sphere, lightCoat, neck, 1.36, 0.96, 0, 0.56, 0.32, 0.35);
      // The muzzle is a tint of the coat, not one fixed colour for every horse.
      make(
        sphere,
        mat(
          new THREE.Color(COATS[lane % COATS.length]).lerp(
            new THREE.Color("#d5b496"),
            0.5,
          ),
        ),
        neck,
        1.65,
        0.91,
        0,
        0.25,
        0.25,
        0.34,
      );
      for (const side of [-1, 1]) {
        const ear = make(
          cone,
          coat,
          neck,
          0.71,
          1.95,
          side * 0.25,
          0.2,
          0.65,
          0.15,
        );
        ear.rotation.z = -0.15;
        make(sphere, cream, neck, 0.95, 1.4, side * 0.36, 0.19, 0.2, 0.08);
        make(sphere, dark, neck, 1.02, 1.42, side * 0.421, 0.09, 0.12, 0.028);
        make(
          sphere,
          cream,
          neck,
          1.045,
          1.465,
          side * 0.44,
          0.028,
          0.04,
          0.017,
        );
        make(sphere, dark, neck, 1.73, 1, side * 0.28, 0.08, 0.065, 0.025);
      }
      // White blaze and bridle; muzzle reaches root x 2.60 (model reference for finish plane).
      make(sphere, cream, neck, 1.06, 1.53, 0, 0.1, 0.045, 0.18);
      const bridle = make(
        shared("bridle", () => new THREE.TorusGeometry(0.36, 0.028, 6, 24)),
        leather,
        neck,
        1.42,
        0.98,
        0,
        1,
        1,
        1,
      );
      bridle.rotation.y = Math.PI / 2;
      // Mane tufts ride the crest of the neck (outside the neck volume, so they
      // are actually visible) and a forelock falls between the ears.
      const crest = { x: 0.37, y: 0.68, tilt: 0.45, long: 0.92, wide: 0.48 };
      for (let i = 0; i < 9; i++) {
        const along = -0.72 + (i / 8) * 1.62,
          out = crest.wide * Math.sqrt(Math.max(0, 1 - along * along)) + 0.05,
          size = 1 - Math.abs(i - 4.5) * 0.045;
        const m = make(
          sphere,
          maneMat,
          neck,
          crest.x +
            Math.sin(crest.tilt) * along * crest.long -
            Math.cos(crest.tilt) * out,
          crest.y +
            Math.cos(crest.tilt) * along * crest.long +
            Math.sin(crest.tilt) * out,
          0,
          0.2 * size,
          0.34 * size,
          0.17 * size,
        );
        m.rotation.z = 0.35 + along * 0.25;
      }
      const forelock = make(
        sphere,
        maneMat,
        neck,
        0.99,
        1.74,
        0,
        0.3,
        0.13,
        0.2,
      );
      forelock.rotation.z = -0.62;
      make(sphere, maneMat, neck, 0.8, 1.84, 0, 0.2, 0.12, 0.2);
      const legs: THREE.Group[] = [],
        knees: THREE.Group[] = [],
        hocks: (THREE.Group | null)[] = [],
        hooves: THREE.Mesh[] = [],
        muscles: THREE.Mesh[] = [];
      const hoofGeometry = shared("hoof", hoofShape);
      for (let i = 0; i < 4; i++) {
        const front = i < 2,
          leg = new THREE.Group(),
          side = i % 2 ? -1 : 1;
        leg.position.set(
          front ? 0.84 : -1.03,
          front ? 1.67 : 1.78,
          side * 0.43,
        );
        body.add(leg);
        legs.push(leg);
        // Scapula slides under the skin; the hindquarter has a larger gluteal mass.
        const muscle = make(
          sphere,
          coat,
          body,
          front ? 0.75 : -1.05,
          front ? 2.06 : 2.12,
          side * 0.4,
          front ? 0.33 : 0.46,
          front ? 0.55 : 0.55,
          front ? 0.27 : 0.31,
        );
        muscles.push(muscle);
        make(
          sphere,
          coat,
          leg,
          0,
          0.02,
          0,
          front ? 0.2 : 0.29,
          front ? 0.24 : 0.34,
          front ? 0.19 : 0.26,
        );
        make(
          shared(front ? "forearm" : "thigh", () =>
            limbSkin(
              front ? 0.93 : 0.63,
              front ? [0.19, 0.235, 0.18, 0.12] : [0.29, 0.31, 0.25, 0.17],
            ),
          ),
          coat,
          leg,
          0,
          0,
          0,
          1,
          1,
          0.94,
        );
        const knee = new THREE.Group();
        knee.position.y = front ? -0.93 : -0.63;
        leg.add(knee);
        knees.push(knee);
        make(
          sphere,
          coat,
          knee,
          0,
          0,
          0,
          front ? 0.135 : 0.18,
          front ? 0.145 : 0.18,
          front ? 0.13 : 0.17,
        );
        let lower = knee,
          length = 0.87;
        if (!front) {
          make(
            shared("gaskin", () => limbSkin(0.72, [0.17, 0.19, 0.135, 0.125])),
            coat,
            knee,
            0,
            0,
            0,
            1,
            1,
            1,
          );
          const hock = new THREE.Group();
          hock.position.y = -0.72;
          knee.add(hock);
          hocks.push(hock);
          make(sphere, coat, hock, -0.025, 0, 0, 0.145, 0.155, 0.12);
          lower = hock;
          length = 0.7;
        } else hocks.push(null);
        make(
          shared("cannon" + length, () =>
            limbSkin(length, [0.12, 0.096, 0.086, 0.12]),
          ),
          coat,
          lower,
          0,
          0,
          0,
          1,
          1,
          1,
        );
        // Fetlock, pastern and a tapered hoof, rather than square blocks at a thin stick end.
        make(sphere, lightCoat, lower, 0, -length + 0.19, 0, 0.135, 0.14, 0.12);
        make(
          shared("pastern", () => limbSkin(0.17, [0.115, 0.105, 0.13])),
          i % 2 ? coat : cream,
          lower,
          0,
          -length + 0.17,
          0,
          1,
          1,
          1,
        );
        hooves.push(
          make(hoofGeometry, dark, lower, 0.035, -length, 0, 1, 1, 1),
        );
      }
      const tail = new THREE.Group();
      tail.position.set(-1.39, 2.46, 0);
      body.add(tail);
      for (let i = 0; i < 4; i++) {
        const t = make(
          sphere,
          maneMat,
          tail,
          -0.25 - i * 0.23,
          -0.1 - i * 0.16,
          0,
          0.45,
          0.2,
          0.2 - i * 0.025,
        );
        t.rotation.z = 0.4;
      }
      make(sphere, silk, body, -0.15, 2.71, 0, 0.77, 0.12, 0.73);
      make(sphere, leather, body, -0.15, 2.82, 0, 0.58, 0.16, 0.56);
      const rider = new THREE.Group();
      rider.position.set(-0.1, 2.8, 0);
      body.add(rider);
      const torso = make(sphere, silk, rider, 0.05, 0.54, 0, 0.36, 0.56, 0.31);
      torso.rotation.z = -0.18;
      // Parts that take the rider's own skin tone once their photo is read.
      const skinParts: THREE.Object3D[] = [];
      const skin = mat("#e4b38d"),
        pants = mat("#284655");
      for (const side of [-1, 1]) {
        const thigh = make(
          sphere,
          pants,
          rider,
          0.02,
          -0.02,
          side * 0.5,
          0.35,
          0.19,
          0.2,
        );
        thigh.rotation.z = -0.5;
        const calf = make(
          sphere,
          pants,
          rider,
          0.25,
          -0.37,
          side * 0.56,
          0.13,
          0.4,
          0.14,
        );
        calf.rotation.z = 0.12;
        make(box, leather, rider, 0.39, -0.7, side * 0.57, 0.43, 0.18, 0.25);
        const arm = make(
          sphere,
          silk,
          rider,
          0.35,
          0.6,
          side * 0.32,
          0.16,
          0.41,
          0.16,
        );
        arm.rotation.z = 0.9;
        skinParts.push(
          make(sphere, skin, rider, 0.68, 0.38, side * 0.28, 0.14, 0.13, 0.13),
        );
        const rein = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.65, 0.39, side * 0.28),
          new THREE.Vector3(1.2, 0.24, side * 0.42),
          new THREE.Vector3(2.15, 0.41, side * 0.3),
        ]);
        make(
          shared(
            "rein" + side,
            () => new THREE.TubeGeometry(rein, 12, 0.016, 5, false),
          ),
          leather,
          rider,
          0,
          0,
          0,
          1,
          1,
          1,
        );
      }
      const head = new THREE.Group();
      head.scale.setScalar(1.7);
      head.position.set(0.15, 1.18, 0);
      rider.add(head);
      skinParts.push(make(sphere, skin, head, 0, 0.18, 0, 0.37, 0.44, 0.35));
      make(sphere, silk, head, 0, 0.46, 0, 0.41, 0.25, 0.4);
      make(box, silk, head, 0.24, 0.37, 0, 0.49, 0.055, 0.66);
      const faceMaterial = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        transparent: true,
        alphaTest: 0.08,
        roughness: 1,
        side: THREE.DoubleSide,
      });
      materials.push(faceMaterial);
      if (person.photo) {
        // The portrait is fitted to the head instead of being stuck on it:
        // exposure is evened out, the edge is feathered into the skin, the
        // surface is a cap of the head's own ellipsoid, and the head, ears
        // and hands are re-tinted to the skin tone found in the photo.
        const image = new Image();
        image.onload = () => {
          if (!alive) return;
          const W = 384,
            H = 512;
          const canvasFace = document.createElement("canvas");
          canvasFace.width = W;
          canvasFace.height = H;
          const ctx = canvasFace.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          // Cover-fit, keeping the face (upper middle of a portrait) in frame.
          const scale = Math.max(W / image.width, H / image.height),
            dw = image.width * scale,
            dh = image.height * scale,
            dx = (W - dw) / 2,
            dy = (H - dh) * 0.4;
          const paint = (filter: string) => {
            ctx.clearRect(0, 0, W, H);
            ctx.filter = filter;
            ctx.drawImage(image, dx, dy, dw, dh);
            ctx.filter = "none";
          };
          const average = (x0: number, y0: number, x1: number, y1: number) => {
            const { data } = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
            let r = 0,
              g = 0,
              bl = 0,
              n = 0;
            for (let i = 0; i < data.length; i += 16)
              if (data[i + 3] > 200) {
                r += data[i];
                g += data[i + 1];
                bl += data[i + 2];
                n++;
              }
            return n ? [r / n, g / n, bl / n] : null;
          };
          paint("none");
          // Even out dark or washed-out photos so every rider reads alike.
          const middle = average(W * 0.25, H * 0.25, W * 0.75, H * 0.8);
          if (middle) {
            const luma =
              (0.2126 * middle[0] + 0.7152 * middle[1] + 0.0722 * middle[2]) /
              255;
            const gain = Math.min(
              1.35,
              Math.max(0.85, 0.6 / Math.max(0.05, luma)),
            );
            paint(
              `brightness(${gain.toFixed(3)}) saturate(1.06) contrast(1.03)`,
            );
          }
          // Cheeks and chin give the skin tone for the rest of the head.
          const tone = average(W * 0.3, H * 0.55, W * 0.7, H * 0.78);
          // Feather the edge so the photo melts into the head.
          ctx.globalCompositeOperation = "destination-in";
          ctx.save();
          ctx.translate(W / 2, H / 2);
          ctx.scale(W / 2, H / 2);
          const fade = ctx.createRadialGradient(0, 0, 0.72, 0, 0, 1);
          fade.addColorStop(0, "rgba(0,0,0,1)");
          fade.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fade;
          ctx.fillRect(-1, -1, 2, 2);
          ctx.restore();
          ctx.globalCompositeOperation = "source-over";
          const texture = new THREE.CanvasTexture(canvasFace);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
          textures.push(texture);
          faceMaterial.map = texture;
          faceMaterial.alphaTest = 0.02;
          faceMaterial.side = THREE.FrontSide;
          faceMaterial.needsUpdate = true;
          const face = make(
            shared(
              "face-cap",
              () =>
                new THREE.SphereGeometry(
                  1,
                  28,
                  20,
                  Math.PI / 2 - 0.84,
                  1.68,
                  0.84,
                  1.74,
                ),
            ),
            faceMaterial,
            head,
            0,
            0.18,
            0,
            0.384,
            0.456,
            0.364,
          );
          face.castShadow = false;
          face.renderOrder = 2;
          if (tone) {
            const skinTone = new THREE.Color(
              tone[0] / 255,
              tone[1] / 255,
              tone[2] / 255,
            ).convertSRGBToLinear();
            for (const part of skinParts) {
              const slot = part.userData.slot as
                [PoolBatch, number] | undefined;
              if (!slot?.[0].mesh) continue;
              slot[0].mesh.setColorAt(slot[1], skinTone);
              if (slot[0].mesh.instanceColor)
                slot[0].mesh.instanceColor.needsUpdate = true;
            }
          }
        };
        image.src = person.photo;
      } else {
        for (const x of [-0.14, 0.14]) {
          make(sphere, cream, head, x, 0.23, 0.31, 0.095, 0.115, 0.065);
          make(sphere, dark, head, x + 0.016, 0.23, 0.365, 0.047, 0.066, 0.024);
          make(
            sphere,
            cream,
            head,
            x + 0.028,
            0.263,
            0.385,
            0.015,
            0.022,
            0.014,
          );
          const eyebrow = make(
            sphere,
            leather,
            head,
            x,
            0.37,
            0.32,
            0.11,
            0.03,
            0.04,
          );
          eyebrow.rotation.z = x > 0 ? -0.12 : 0.12;
        }
        make(sphere, skin, head, 0, 0.11, 0.385, 0.09, 0.08, 0.075);
        make(
          sphere,
          mat("#eb9682"),
          head,
          -0.22,
          0.06,
          0.275,
          0.07,
          0.043,
          0.018,
        );
        make(
          sphere,
          mat("#eb9682"),
          head,
          0.22,
          0.06,
          0.275,
          0.07,
          0.043,
          0.018,
        );
        const smile = make(
          shared(
            "smile",
            () => new THREE.TorusGeometry(0.105, 0.018, 6, 16, Math.PI),
          ),
          leather,
          head,
          0,
          -0.015,
          0.34,
          1,
          0.65,
          1,
        );
        smile.rotation.z = Math.PI;
      }
      // Toy-like tailoring: helmet stripe, collar, cuffs, gold fasteners, boots.
      make(sphere, cream, head, 0, 0.53, 0.06, 0.055, 0.22, 0.365);
      for (const side of [-1, 1]) {
        skinParts.push(
          make(sphere, skin, head, side * 0.355, 0.16, 0, 0.085, 0.14, 0.1),
        );
        make(box, gold, rider, 0.4, -0.64, side * 0.704, 0.12, 0.1, 0.025);
        make(sphere, cream, rider, 0.63, 0.4, side * 0.28, 0.14, 0.13, 0.14);
      }
      make(sphere, cream, rider, 0.07, 0.94, 0, 0.28, 0.1, 0.29);
      make(box, gold, rider, 0.29, 0.13, 0.24, 0.13, 0.12, 0.055);
      for (const y of [0.3, 0.48, 0.66])
        make(sphere, gold, rider, 0.2, y, 0.287, 0.035, 0.035, 0.025);
      make(sphere, cream, body, -0.18, 2.72, 0, 0.79, 0.04, 0.75);
      make(sphere, silk, body, -0.18, 2.77, 0, 0.77, 0.055, 0.73);
      // Speed sparks remain attached to the physical horse during a timed surge.
      const boost = new THREE.Group();
      root.add(boost);
      boost.visible = false;
      for (let j = 0; j < 7; j++) {
        const spark = make(
          shared("spark", () => new THREE.OctahedronGeometry(0.16)),
          boostMat,
          boost,
          -1.8 - j * 0.3,
          0.4 + (j % 3) * 0.55,
          Math.sin(j * 3) * 0.65,
          1,
          1,
          1,
        );
        spark.rotation.z = j;
      }
      const ring = make(
        shared("ring", () => new THREE.TorusGeometry(0.85, 0.045, 6, 32)),
        boostMat,
        boost,
        0,
        0.2,
        0,
        1.8,
        1,
        1,
      );
      ring.rotation.x = Math.PI / 2;
      const numberTex = textTexture(
        String(lane + 1),
        "#ffffff",
        COLORS[lane % COLORS.length],
        128,
      );
      const numMat = new THREE.MeshStandardMaterial({
        map: numberTex,
        roughness: 1,
      });
      materials.push(numMat);
      // The saddle number is too thin to cast a visible shadow.
      make(
        shared("number", () => new THREE.PlaneGeometry(0.46, 0.38)),
        numMat,
        body,
        -0.1,
        2.5,
        0.69,
        1,
        1,
        1,
      ).castShadow = false;
      const labelMat = new THREE.SpriteMaterial({
        map: textTexture(
          `${lane + 1}  ${person.name}`,
          "#fff5df",
          "#193e39",
          512,
        ),
        depthTest: false,
      });
      materials.push(labelMat);
      const label = new THREE.Sprite(labelMat);
      label.position.set(0, 5.45, 0);
      label.scale.set(2.9, 0.72, 1);
      root.add(label);
      pooling = false;
      return {
        root,
        body,
        barrel,
        muscles,
        legs,
        knees,
        hocks,
        hooves,
        cycle: lane * 0.17,
        blend: 0,
        lean: 0,
        speed: 0,
        travelled: 0,
        tail,
        neck,
        rider,
        label,
        boost,
        head,
      };
    };
    const horses = people.map(createHorse);
    const pool = [...poolBatches.values()];
    for (const batch of pool) {
      const mesh = new THREE.InstancedMesh(
        batch.geometry,
        batch.material,
        batch.proxies.length,
      );
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.colors.forEach((color, i) => mesh.setColorAt(i, color));
      mesh.frustumCulled = false;
      mesh.castShadow = batch.geometry !== sphereLo;
      mesh.receiveShadow = false;
      scene.add(mesh);
      batch.mesh = mesh;
    }
    // Copies each joint's world matrix into its instance slot; parts under a
    // hidden group (speed sparks) collapse to a point instead of being drawn.
    scene.matrixWorldAutoUpdate = false;
    const syncPool = () => {
      scene.updateMatrixWorld();
      for (const batch of pool) {
        const mesh = batch.mesh!,
          array = mesh.instanceMatrix.array;
        for (let i = 0; i < batch.proxies.length; i++) {
          const proxy = batch.proxies[i];
          let shown = true;
          for (
            let node: THREE.Object3D | null = proxy;
            node && node !== scene;
            node = node.parent
          )
            if (!node.visible) {
              shown = false;
              break;
            }
          if (shown) array.set(proxy.matrixWorld.elements, i * 16);
          else {
            array.fill(0, i * 16, i * 16 + 16);
            array[i * 16 + 15] = 1;
          }
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
    horses.forEach((h) => (h.boost.visible = true));
    syncPool();
    renderer.compile(scene, camera);
    horses.forEach((h) => (h.boost.visible = false));
    const dustGeometry = geometry(new THREE.BufferGeometry());
    const dustCount = people.length * 20;
    const dustPositions = new Float32Array(dustCount * 3);
    dustGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(dustPositions, 3),
    );
    const dustMaterial = new THREE.PointsMaterial({
      color: "#e6c997",
      size: 0.18,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });
    materials.push(dustMaterial);
    const dust = new THREE.Points(dustGeometry, dustMaterial);
    scene.add(dust);
    let width = 1,
      height = 1;
    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    let angle = 0,
      elevation = 0,
      zoom = 1,
      pointer: { x: number; y: number } | null = null;
    // Eased separately from position/look: raw heading can flip when the race lead changes hands.
    let smoothedHeading: number | null = null;
    // Broadcast framing (center + zoom) is recomputed from raw horse positions every
    // frame; ease it too, or a fast-closing gap makes the whole shot judder.

    const down = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
      renderer.domElement.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!pointer) return;
      angle += (e.clientX - pointer.x) * 0.006;
      elevation = THREE.MathUtils.clamp(
        elevation + (e.clientY - pointer.y) * 0.04,
        -7,
        20,
      );
      pointer = { x: e.clientX, y: e.clientY };
    };
    const up = () => {
      pointer = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom = THREE.MathUtils.clamp(zoom + e.deltaY * 0.0006, 0.6, 1.8);
    };
    const canvas = renderer.domElement;
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    const contextLost = (e: Event) => {
      e.preventDefault();
      setError("The 3D view was interrupted. Reload the page to continue.");
      errorRef.current?.("3D view interrupted");
    };
    canvas.addEventListener("webglcontextlost", contextLost);
    const frameDurations: number[] = [];
    let qualityLevel = 0,
      governAfter = 0;
    let lastMetrics = 0;
    let previousSimTime = 0;
    let lastTime = performance.now(),
      orbitTime = 0;
    const look = new THREE.Vector3(34, 2, 28);
    camera.position.set(22, 19, 59);
    const REST_POSE = [0, 1, 2, 3].map((idx) =>
      idx < 2
        ? hoofCycle(0.18, true, 0, { ground: 1.44 })
        : hindCycle(0.18, 0, { ground: 1.55 }),
    );
    // Warm-up: draw everything once with culling off so every shader variant,
    // vertex buffer and texture is created now. Otherwise each object pays
    // that cost the first time the camera reaches it, which shows up as a
    // freeze-then-jump in the middle of a race.
    {
      const culled: THREE.Object3D[] = [];
      scene.traverse((object) => {
        if (object.frustumCulled) {
          culled.push(object);
          object.frustumCulled = false;
        }
      });
      const dustShown = dust.visible;
      dust.visible = true;
      horses.forEach((h) => (h.boost.visible = true));
      textures.forEach((texture) => renderer.initTexture(texture));
      syncPool();
      renderer.render(scene, camera);
      horses.forEach((h) => (h.boost.visible = false));
      dust.visible = dustShown;
      culled.forEach((object) => (object.frustumCulled = true));
    }
    // ?perf in the address bar shows a small recorder: every long frame is
    // split into our own stages, so a hitch can be blamed on game code, on the
    // interface, or on something outside the page (GPU, driver, other apps).
    const perfOn =
      typeof location !== "undefined" &&
      new URLSearchParams(location.search).has("perf");
    let perfBox: HTMLPreElement | null = null;
    const perfLong: string[] = [];
    const perfScripts: string[] = [];
    let perfFrames = 0,
      perfLongCount = 0,
      perfWorst = 0,
      perfSince = performance.now(),
      perfFps = 0,
      perfObserver: PerformanceObserver | null = null;
    if (perfOn && !showroom) {
      perfBox = document.createElement("pre");
      perfBox.style.cssText =
        "position:absolute;left:8px;bottom:8px;z-index:50;margin:0;padding:8px 10px;max-width:70%;" +
        "font:12px/1.45 Consolas,monospace;white-space:pre-wrap;pointer-events:none;" +
        "background:rgba(0,0,0,.78);color:#b9ffb0;border-radius:8px";
      container.appendChild(perfBox);
      try {
        perfObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            scripts?: {
              invoker?: string;
              sourceFunctionName?: string;
              duration: number;
            }[];
          })[])
            for (const script of entry.scripts ?? [])
              if (script.duration > 25) {
                perfScripts.push(
                  `${Math.round(script.duration)}ms ${script.sourceFunctionName || "?"} <- ${(script.invoker || "").slice(-48)}`,
                );
                if (perfScripts.length > 4) perfScripts.shift();
              }
        });
        perfObserver.observe({ type: "long-animation-frame" });
      } catch {
        /* Long Animation Frames is not available in this browser. */
      }
    }
    // Opening-reel shots as [x, y, z] camera offsets at the start and end of
    // each shot, in the lead horse's frame (x ahead, y up, z to its right).
    const SHOW_SPEED = 8,
      SHOT_SECONDS = 6,
      MONUMENT_SHOT = 3;
    const SHOTS = [
      [9, 4.2, 11, 3, 3.6, 10],
      [-16, 19, 30, -8, 25, 34],
      [18, 2.2, 5, 13, 2.6, 3.5],
      [0, 0, 0, 0, 0, 0],
      [-13, 4.5, -3.5, -10, 3.4, -2],
      [5, 2, -9, -1, 2.4, -8],
    ];
    let lastShot = -1;
    const calmMotion =
      typeof matchMedia !== "undefined" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    let curtain: HTMLDivElement | null = null;
    if (cinematic && !calmMotion) {
      curtain = document.createElement("div");
      curtain.style.cssText =
        "position:absolute;inset:0;background:#0f2622;opacity:0;pointer-events:none";
      container.appendChild(curtain);
    }
    const render = (now: number) => {
      if (!alive) return;
      const perfStart = perfOn ? performance.now() : 0;
      // Queue the next frame first, so one bad frame can never stop the loop.
      frameId = requestAnimationFrame(render);
      // The first callback's timestamp can be earlier than the clock read
      // during setup; never let time run backwards.
      const frameDuration = Math.max(0, now - lastTime);
      const dt = Math.min(0.05, frameDuration / 1000);
      lastTime = now;
      orbitTime += dt;
      tick?.current?.(now);
      const perfTick = perfOn ? performance.now() : 0;
      const state = frame.current;
      const t = showroom ? orbitTime : state.time;
      // Every front door uses the same race clock: no staggered opening.
      const release = THREE.MathUtils.clamp(state.time / 0.18, 0, 1);
      doors.forEach(({ hinge, side }) => {
        hinge.rotation.y =
          -side * (1 - Math.pow(1 - release, 3)) * Math.PI * 0.49;
      });
      if (release !== doorRelease) {
        doorRelease = release;
        syncDoors();
      }
      beacon.material = state.time > 0 ? leaf : red;
      // Clear the mobile structure after the field leaves, before a later lap.
      barrier.visible = !showroom;
      const clearing = THREE.MathUtils.smoothstep(state.time, 3, 8) * 38;
      barrier.position.set(
        start.x + Math.sin(start.yaw) * clearing,
        0,
        start.z + Math.cos(start.yaw) * clearing,
      );

      const simDelta = showroom
        ? dt
        : Math.max(0, state.time - previousSimTime);
      previousSimTime = state.time;
      horses.forEach((rig, i) => {
        const p = showroom ? 0 : state.progress[i] || 0;
        const finish = state.finishes[i],
          elapsedFinish = finish == null ? 0 : Math.max(0, state.time - finish);
        const spot = i - (people.length - 1) / 2;
        const lead = cinematic
          ? trackPoint(14 + orbitTime * SHOW_SPEED - Math.abs(spot) * 1.6, 28)
          : null;
        const route = lead
          ? {
              x: lead.x + Math.sin(lead.yaw) * spot * 3.3,
              z: lead.z + Math.cos(lead.yaw) * spot * 3.3,
              yaw: lead.yaw,
              curvature: lead.curvature,
            }
          : showroom
            ? {
                x: 34 - Math.abs(spot) * 1.6,
                z: 28 + spot * 3.3,
                yaw: 0,
                curvature: 0,
              }
            : racePoint(
                p,
                i,
                Math.min(10, elapsedFinish * 6),
                distance,
                people.length,
              );
        rig.root.position.set(route.x, 0, route.z);
        rig.root.rotation.y = route.yaw;
        const active =
          showroom ||
          (state.time > 0 && (finish == null || elapsedFinish < 1.6));
        const speed = showroom ? 34 : state.speeds[i] || 0;
        rig.speed += (speed - rig.speed) * (1 - Math.exp(-simDelta * 4));
        const gallop = THREE.MathUtils.smoothstep(rig.speed, 30, 48);
        const surge = state.boosts?.[i] || 0;
        // Contact timing stays fixed through acceleration. Changing phase offsets
        // or stance duration mid-stride makes all four legs snap into a new pose.
        const shape = {
          duty: STANCE,
          stride: STRIDE,
          lift: 0.56 + 0.13 * gallop,
        };
        const showSpeed = cinematic ? SHOW_SPEED : 4.8;
        const worldSpeed = showroom ? showSpeed : speed * WORLD_PER_METRE;
        const travelled =
          p * distance * WORLD_PER_METRE + Math.min(10, elapsedFinish * 6);
        rig.cycle = advanceStride(
          rig.cycle,
          showroom ? simDelta * showSpeed : travelled - rig.travelled,
        );
        rig.travelled = travelled;
        const phase = rig.cycle * Math.PI * 2;
        const strength = active ? Math.max(0, 1 - elapsedFinish / 1.6) : 0;
        const desiredLean = active
          ? Math.min(0.14, worldSpeed * worldSpeed * route.curvature * 0.026)
          : 0;
        rig.lean += (desiredLean - rig.lean) * (1 - Math.exp(-simDelta * 5));
        rig.body.rotation.x = -rig.lean;
        // Standing and galloping poses cross-fade instead of switching in one frame.
        rig.blend += ((active ? 1 : 0) - rig.blend) * (1 - Math.exp(-dt * 7));
        const blend = rig.blend;
        const bounce =
          (1 - Math.cos(phase * 2)) *
            0.5 *
            (0.06 + 0.035 * gallop) *
            strength *
            blend +
          Math.sin(t * 1.6 + i) * 0.018 * (1 - blend);
        const bound =
          active && !route.curvature
            ? Math.pow(Math.max(0, (surge - 0.82) / 0.18), 2) * 0.34
            : 0;
        rig.body.position.y = bounce + bound;
        rig.body.rotation.z = active
          ? (Math.sin(phase + 0.5) * 0.018 - surge * 0.016) * strength
          : 0;
        rig.legs.forEach((leg, idx) => {
          const cycle = rig.cycle + GALLOP_OFFSETS[idx];
          const ground = idx < 2 ? 1.44 : 1.55;
          const legShape = { ...shape, ground };
          const provisional =
            idx < 2
              ? hoofCycle(cycle, true, 0, legShape)
              : hindCycle(cycle, 0, legShape);
          const pitch = rig.body.rotation.z,
            bank = rig.body.rotation.x;
          const lift = provisional.y + ground;
          // Solve back into torso space: pitch, banking and suspension must not
          // make a planted hoof float above or tunnel below the track.
          const desiredY =
            ((0.23 +
              lift +
              bound -
              rig.body.position.y +
              Math.sin(bank) * leg.position.z) /
              Math.cos(bank) -
              Math.sin(pitch) * (leg.position.x + provisional.x)) /
              Math.cos(pitch) -
            leg.position.y;
          const compensation = -ground + lift - desiredY;
          const gait =
            idx < 2
              ? hoofCycle(cycle, true, compensation, legShape)
              : hindCycle(cycle, compensation, legShape);
          const rest = REST_POSE[idx];
          leg.rotation.z = rest.hip + (gait.hip - rest.hip) * blend;
          rig.knees[idx].rotation.z =
            rest.knee + (gait.knee - rest.knee) * blend;
          if (idx >= 2 && rig.hocks[idx]) {
            const restHock = (rest as ReturnType<typeof hindCycle>).hock,
              gaitHock = (gait as ReturnType<typeof hindCycle>).hock;
            rig.hocks[idx]!.rotation.z =
              restHock + (gaitHock - restHock) * blend;
          }
          const total =
            leg.rotation.z +
            rig.knees[idx].rotation.z +
            (rig.hocks[idx]?.rotation.z || 0) +
            rig.body.rotation.z;
          rig.hooves[idx].rotation.z =
            (gait.planted ? 0 : -0.25 * Math.sin(cycle * Math.PI * 2) * blend) -
            total;
        });
        rig.barrel.scale.z = 1 + Math.sin(phase * 0.5) * 0.009 * strength;
        rig.muscles.forEach((m, j) => {
          const swing = rig.legs[j].rotation.z;
          m.rotation.z = (j < 2 ? -0.18 : 0.12) + swing * 0.12;
          m.scale.y =
            (j < 2 ? 0.55 : 0.55) *
            (1 + Math.sin(phase + (j % 2) * Math.PI) * 0.025 * strength);
        });
        rig.tail.rotation.x = Math.sin(t * 7 + i) * 0.13;
        rig.tail.rotation.z = -0.1 + Math.sin(phase - 0.8) * 0.11 * strength;
        rig.neck.rotation.z =
          (Math.sin(phase + 0.8) * 0.07 - surge * 0.06) * strength;
        rig.rider.position.y =
          2.8 + Math.sin(phase + Math.PI) * 0.09 * strength;
        rig.rider.rotation.z =
          -0.09 - surge * 0.16 + Math.sin(phase) * 0.045 * strength;
        rig.rider.rotation.x = -rig.lean * 0.25;
        rig.label.visible = !showroom;
        const boosting =
          state.running && (state.boosts?.[i] || 0) > 0.35 && finish == null;
        rig.boost.visible = boosting;
        rig.boost.children.forEach((spark, j) => {
          spark.rotation.y = t * 4 + j;
          spark.scale.setScalar(0.8 + Math.sin(t * 16 + j) * 0.25);
        });
        rig.head.rotation.y = showroom ? Math.sin(t * 0.8) * 0.1 : -0.1;
      });
      const pack = broadcastTarget(state.progress, distance);
      let centerX = pack.x,
        centerZ = pack.z,
        heading = pack.yaw,
        offsetX = -16,
        offsetY = 24,
        offsetZ = 38;
      // Opening reel: a fixed list of shots around the lapping horses, cut every
      // few seconds like a broadcast title sequence.
      let cut = false,
        opening = false,
        worldShot: { eye: THREE.Vector3; target: THREE.Vector3 } | null = null;
      if (cinematic) {
        const lead = trackPoint(14 + orbitTime * SHOW_SPEED, 28);
        centerX = lead.x;
        centerZ = lead.z;
        heading = lead.yaw;
        const shot = calmMotion
            ? 0
            : Math.floor(Math.max(0, orbitTime) / SHOT_SECONDS) % SHOTS.length,
          u = calmMotion ? 0.5 : (orbitTime % SHOT_SECONDS) / SHOT_SECONDS,
          [x0, y0, z0, x1, y1, z1] = SHOTS[shot];
        offsetX = x0 + (x1 - x0) * u;
        offsetY = y0 + (y1 - y0) * u;
        offsetZ = z0 + (z1 - z0) * u;
        if (shot === MONUMENT_SHOT) {
          const sweep = 0.9 + u * 0.7;
          worldShot = {
            eye: new THREE.Vector3(
              60 + Math.cos(sweep) * 34,
              7 + u * 5,
              Math.sin(sweep) * 34,
            ),
            target: new THREE.Vector3(60, 8.5, 0),
          };
        }
        if (shot !== lastShot) {
          // The very first frame also lands straight on its framing, but
          // without the dip to black that marks a cut.
          cut = true;
          opening = lastShot < 0;
          lastShot = shot;
        }
      } else if (showroom) {
        centerX = 34;
        centerZ = 28;
        offsetX = 7;
        offsetY = 6;
        offsetZ = 12;
        heading = 0;
      } else if (cameraRef.current === "follow") {
        const h = horses[focusRef.current % horses.length];
        centerX = h.root.position.x;
        centerZ = h.root.position.z;
        heading = h.root.rotation.y;
        offsetX = -8;
        offsetY = 6;
        offsetZ = 10;
      } else if (cameraRef.current === "overview") {
        centerX = 60;
        centerZ = 0;
        offsetX = 0;
        const extent = width < 650 ? 90 : 170;
        const distance = Math.max(
          145,
          extent / (2 * Math.tan(THREE.MathUtils.degToRad(21)) * camera.aspect),
        );
        offsetY = distance * 0.9;
        offsetZ = distance * 0.5;
        heading = width < 650 ? Math.PI / 2 : 0;
      }
      if (width < 650 && !showroom && cameraRef.current !== "overview") {
        offsetY *= 1.25;
        offsetZ *= 1.25;
      }
      if (smoothedHeading === null) smoothedHeading = heading;
      else {
        const diff = Math.atan2(
          Math.sin(heading - smoothedHeading),
          Math.cos(heading - smoothedHeading),
        );
        smoothedHeading += diff * (1 - Math.exp(-dt * 5));
      }
      const a =
          angle -
          smoothedHeading +
          (showroom && !cinematic ? Math.sin(orbitTime * 0.1) * 0.14 : 0),
        ox = (offsetX * Math.cos(a) - offsetZ * Math.sin(a)) * zoom,
        oz = (offsetX * Math.sin(a) + offsetZ * Math.cos(a)) * zoom;
      const desired = new THREE.Vector3(
        centerX + ox,
        Math.max(cinematic ? 1.4 : 3.5, offsetY + elevation) * zoom,
        centerZ + oz,
      );
      const lookAt = new THREE.Vector3(centerX, showroom ? 2.2 : 2, centerZ);
      if (worldShot) {
        desired.copy(worldShot.eye);
        lookAt.copy(worldShot.target);
      }
      if (cut) {
        // A cut lands on the new framing at once instead of flying there.
        camera.position.copy(desired);
        look.copy(lookAt);
        smoothedHeading = heading;
        if (curtain && !opening) {
          curtain.style.transition = "none";
          curtain.style.opacity = "0.9";
          void curtain.offsetWidth;
          curtain.style.transition = "opacity 0.7s ease-out";
          curtain.style.opacity = "0";
        }
      }
      camera.position.lerp(desired, 1 - Math.exp(-dt * (cinematic ? 9 : 4)));
      look.lerp(lookAt, 1 - Math.exp(-dt * (cinematic ? 12 : 6)));
      camera.lookAt(look);
      // Keep the action clear in every camera: fog starts beyond the subject.
      fog.near = Math.max(110, camera.position.distanceTo(look) * 1.5);
      fog.far = fog.near + 330;
      scene.backgroundRotation.y = t * 0.004;
      sun.position.set(centerX - 25, 55, centerZ + 25);
      sun.target.position.set(centerX, 0, centerZ);
      dust.visible = state.running || showroom;
      for (let i = 0; i < dustCount; i++) {
        const h = horses[Math.floor(i / 20)],
          cycle = (t * 1.8 + i * 0.173) % 1;
        const yaw = h.root.rotation.y,
          trail = -1.4 - cycle * 3,
          side = Math.sin(i * 19) * cycle;
        dustPositions[i * 3] =
          h.root.position.x + Math.cos(yaw) * trail + Math.sin(yaw) * side;
        dustPositions[i * 3 + 1] = 0.2 + cycle * 0.8;
        dustPositions[i * 3 + 2] =
          h.root.position.z - Math.sin(yaw) * trail + Math.cos(yaw) * side;
      }
      dustGeometry.attributes.position.needsUpdate = true;
      flags.children.forEach((flag, i) => {
        flag.rotation.x = Math.sin(t * 2 + i) * 0.18;
      });
      balloons.forEach((b, i) => {
        b.rotation.z = Math.sin(t * 1.5 + i) * 0.055;
        b.position.y = 8.2 + Math.sin(t + i) * 0.22;
      });
      windmills.forEach((w) => {
        w.rotation.z = t * 0.4;
      });
      const perfAnim = perfOn ? performance.now() : 0;
      syncPool();
      const perfSync = perfOn ? performance.now() : 0;
      renderer.render(scene, camera);
      if (perfBox) {
        const end = performance.now(),
          own = end - perfStart;
        perfFrames++;
        if (state.running && frameDuration > 50 && frameDuration < 5000) {
          perfLongCount++;
          perfWorst = Math.max(perfWorst, frameDuration);
          perfLong.push(
            `${state.time.toFixed(1)}s  ${Math.round(frameDuration)}ms = logic ${(perfTick - perfStart).toFixed(0)} anim ${(perfAnim - perfTick).toFixed(0)} sync ${(perfSync - perfAnim).toFixed(0)} draw ${(end - perfSync).toFixed(0)} outside ${Math.max(0, frameDuration - own).toFixed(0)}`,
          );
          if (perfLong.length > 6) perfLong.shift();
        }
        if (now - perfSince > 1000) {
          perfFps = (perfFrames * 1000) / (now - perfSince);
          perfFrames = 0;
          perfSince = now;
          const text =
            `${perfFps.toFixed(0)} fps · ${people.length} horses · ${renderer.info.render.calls} draws · ${(renderer.info.render.triangles / 1e6).toFixed(2)}M tris\n` +
            `long frames (>50ms) ${perfLongCount} · worst ${Math.round(perfWorst)}ms q${qualityLevel} pr${renderer.getPixelRatio().toFixed(2)}\n` +
            perfLong.join("\n") +
            (perfScripts.length
              ? "\nscript: " + perfScripts.join("\nscript: ")
              : "");
          perfBox.textContent = text;
          canvas.dataset.perf = text;
        }
      }
      if (state.running && frameDuration < 750) {
        frameDurations.push(frameDuration);
        if (frameDurations.length > 180) frameDurations.shift();
      }
      // Safety net for weak or hot machines: if a meaningful share of recent
      // frames were long, give up a little resolution, then shadow detail.
      // A steady 30 or 60 fps never trips it.
      if (
        state.running &&
        qualityLevel < 3 &&
        now > governAfter &&
        frameDurations.length >= 120
      ) {
        let long = 0;
        for (const d of frameDurations) if (d > 40) long++;
        if (long >= 9) {
          qualityLevel++;
          if (qualityLevel === 1)
            renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1));
          else if (qualityLevel === 2) {
            sun.shadow.mapSize.set(1024, 1024);
            sun.shadow.map?.dispose();
            sun.shadow.map = null;
          } else renderer.setPixelRatio(0.85);
          frameDurations.length = 0;
          canvas.dataset.quality = String(qualityLevel);
        }
        governAfter = now + 3000;
      }
      if (now - lastMetrics > 1000 && frameDurations.length) {
        const sorted = [...frameDurations].sort((a, b) => a - b);
        canvas.dataset.frameP95 =
          sorted[Math.floor(sorted.length * 0.95)].toFixed(1);
        canvas.dataset.drawCalls = String(renderer.info.render.calls);
        canvas.dataset.triangles = String(renderer.info.render.triangles);
        lastMetrics = now;
      }
    };
    frameId = requestAnimationFrame(render);
    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      perfObserver?.disconnect();
      perfBox?.remove();
      curtain?.remove();
      observer.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("webglcontextlost", contextLost);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [people, frame, showroom, cinematic, distance, tick,
    brandName,
    brandLogoUrl,
    brandColor,
  ]); // onError must not recreate the renderer during a race.
  return (
    <div className="scene3d" ref={host}>
      {error && (
        <div className="webgl-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
