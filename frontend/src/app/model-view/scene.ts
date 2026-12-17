import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CubicBezierCurve3,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Schema } from '../sources/sources.api';
import { layOut, ModelGraph, Slab, SLAB_WIDTH } from './model-graph';
import { drawFace } from './slab-face';

const DEPTH = 0.2;
const CORNER = 0.14;
const FIELD = 30;
const START = { angle: -0.24, tilt: 0.17 };
const SWING = 0.11;
/** Brightness of a slab's front. Any more and white swallows the thin letters. */
const FACE = 0.62;
const GLOW = 0.4;
const EDGE = new Color('#e9eeff');
const WIRE = new Color('#6f8dff');
const WIRE_LIT = new Color('#ffffff');
const WIRE_DIM = new Color('#24409c');

interface Piece {
  slab: Slab;
  group: Group;
  body: Mesh;
  face: MeshLambertMaterial;
  edge: MeshStandardMaterial;
  lift: number;
}
interface Link {
  parent: number;
  child: number;
  curve: CubicBezierCurve3;
  length: number;
  paint: MeshStandardMaterial;
  first: number;
  drops: number;
}
export interface SceneEvents {
  hover(table: number | null): void;
  select(table: number | null): void;
  lost(): void;
}

/** The moving picture. Knows nothing about Angular; call `dispose` when done. */
export class ModelScene {
  private readonly renderer = new WebGLRenderer({ antialias: true, alpha: true });
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD, 1, 0.1, 400);
  private readonly lamp = new DirectionalLight('#ffffff', 2.4);
  private readonly world = new Group();
  private readonly environment: Texture;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly cleanUp = new AbortController();
  private readonly watchers: { disconnect(): void }[] = [];

  private schema: Schema = { tables: [], relationships: [] };
  private graph: ModelGraph = { slabs: [], wires: [] };
  private pieces: Piece[] = [];
  private links: Link[] = [];
  private drops?: InstancedMesh;

  private hovered: number | null = null;
  private selected: number | null = null;
  private dragging = false;
  private onScreen = false;
  private frame = 0;
  private last = 0;
  private clock = 0;
  private swing = 1;
  private zoom = 1;
  /** Where the camera is, and where it is going. */
  private readonly now = { ...START, distance: 20, target: new Vector3() };
  private readonly goal = { ...START, distance: 20, target: new Vector3() };

  constructor(
    private readonly host: HTMLElement,
    private readonly events: SceneEvents,
  ) {
    // At least 1.5, so that the small labels stay crisp on ordinary screens.
    this.renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.display = 'block';
    canvas.style.touchAction = 'pan-y';
    // Whatever is left of the floor fades out before the edges of the picture.
    canvas.style.maskImage =
      'linear-gradient(to top, transparent, #000 36px), linear-gradient(to right, transparent, #000 24px)';
    canvas.style.maskComposite = 'intersect';
    host.append(canvas);

    const maker = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = maker.fromScene(room, 0.05).texture;
    room.dispose();
    maker.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.45;
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(2048, 2048);
    this.lamp.shadow.radius = 6;
    this.lamp.shadow.bias = -0.0005;
    this.lamp.shadow.normalBias = 0.03;
    const rim = new DirectionalLight('#8fa8ff', 1.6);
    rim.position.set(6, 3, -8);
    const fill = new AmbientLight('#dce5ff', 0.55);
    this.scene.add(this.world, this.lamp, this.lamp.target, rim, fill);

    this.listen(canvas);
    const size = new ResizeObserver(() => this.resize());
    size.observe(host);
    const sight = new IntersectionObserver(([entry]) => {
      this.onScreen = entry.isIntersecting;
      this.wake();
    });
    sight.observe(host);
    this.watchers.push(size, sight);
  }

  show(schema: Schema): void {
    this.schema = schema;
    const aspect = this.host.clientWidth / Math.max(this.host.clientHeight, 1);
    const graph = layOut(schema, aspect || 1);
    if (JSON.stringify(graph) !== JSON.stringify(this.graph)) {
      this.graph = graph;
      this.hovered = null;
      if (this.selected !== null && !graph.slabs[this.selected]) this.selected = null;
      this.build();
    }
    this.aim(true);
  }

  highlight(table: number | null): void {
    if (this.hovered === table) return;
    this.hovered = table;
    this.wake();
  }

  /** Moves the camera to one table, or back to all of them. */
  select(table: number | null): void {
    this.selected = table;
    this.zoom = 1;
    this.goal.angle = table === null ? START.angle : this.graph.slabs[table].turn - 0.12;
    this.goal.tilt = table === null ? START.tilt : 0.08;
    this.aim();
  }

  zoomBy(factor: number): void {
    this.zoom = MathUtils.clamp(this.zoom * factor, 0.35, 1.6);
    this.aim();
  }

  turnBy(angle: number, tilt: number): void {
    this.goal.angle = MathUtils.clamp(this.goal.angle + angle, -1.15, 1.15);
    this.goal.tilt = MathUtils.clamp(this.goal.tilt + tilt, -0.1, 0.9);
    this.wake();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.cleanUp.abort();
    this.watchers.forEach((watcher) => watcher.disconnect());
    this.onScreen = false;
    this.clear();
    this.environment.dispose();
    this.lamp.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private listen(canvas: HTMLCanvasElement): void {
    const { signal } = this.cleanUp;
    const pointer = new Vector2();
    const ray = new Raycaster();
    let start = { x: 0, y: 0 };
    let last = { x: 0, y: 0 };
    const under = (event: PointerEvent): number | null => {
      const box = canvas.getBoundingClientRect();
      pointer.set(
        ((event.clientX - box.left) / box.width) * 2 - 1,
        1 - ((event.clientY - box.top) / box.height) * 2,
      );
      ray.setFromCamera(pointer, this.camera);
      const hit = ray.intersectObjects(this.pieces.map((piece) => piece.body))[0];
      return hit ? this.pieces.findIndex((piece) => piece.body === hit.object) : null;
    };
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button) return;
        this.dragging = true;
        start = last = { x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (this.dragging) {
          this.turnBy((last.x - event.clientX) * 0.006, (event.clientY - last.y) * 0.004);
          last = { x: event.clientX, y: event.clientY };
          return;
        }
        const table = under(event);
        canvas.style.cursor = table === null ? '' : 'pointer';
        if (table !== this.hovered) {
          this.highlight(table);
          this.events.hover(table);
        }
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (event) => {
        if (!this.dragging) return;
        this.dragging = false;
        this.wake();
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
        const table = under(event);
        if (table !== null) this.events.select(table === this.selected ? null : table);
      },
      { signal },
    );
    canvas.addEventListener('pointercancel', () => (this.dragging = false), { signal });
    canvas.addEventListener(
      'pointerleave',
      () => {
        this.highlight(null);
        this.events.hover(null);
      },
      { signal },
    );
    // The page keeps scrolling unless the reader is working in the picture.
    canvas.addEventListener(
      'wheel',
      (event) => {
        if (!event.ctrlKey && !this.host.contains(document.activeElement)) return;
        event.preventDefault();
        this.zoomBy(Math.exp(MathUtils.clamp(event.deltaY, -100, 100) * 0.0016));
      },
      { signal, passive: false },
    );
    canvas.addEventListener('webglcontextlost', () => this.events.lost(), { signal });
    document.addEventListener('visibilitychange', () => this.wake(), { signal });
    this.still.addEventListener('change', () => this.wake(), { signal });
  }

  private clear(): void {
    this.world.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      const material = object.material as MeshStandardMaterial;
      material.map?.dispose();
      material.alphaMap?.dispose();
      material.dispose();
    });
    this.drops?.dispose();
    this.drops = undefined;
    this.world.clear();
    this.pieces = [];
    this.links = [];
  }

  private build(): void {
    this.clear();
    const { slabs } = this.graph;
    if (!slabs.length) return;
    const scale = slabs.length > 8 ? 230 : 320;
    const sharpness = this.renderer.capabilities.getMaxAnisotropy();
    const bevel = 0.035;
    this.pieces = slabs.map((slab) => {
      const outline = roundedOblong(SLAB_WIDTH, slab.height, CORNER);
      const edge = new MeshStandardMaterial({ color: EDGE, roughness: 0.28, metalness: 0.05 });
      const body = new Mesh(
        new ExtrudeGeometry(outline, {
          depth: DEPTH - 2 * bevel,
          bevelThickness: bevel,
          bevelSize: bevel,
          bevelSegments: 4,
          curveSegments: 10,
        }),
        edge,
      );
      body.position.z = bevel - DEPTH;
      const map = new CanvasTexture(drawFace(slab, scale));
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = sharpness;
      const front = new ShapeGeometry(outline, 10);
      const uv = front.attributes['uv'];
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) / SLAB_WIDTH + 0.5, uv.getY(i) / slab.height + 0.5);
      const face = new MeshLambertMaterial({
        map,
        emissive: '#ffffff',
        emissiveMap: map,
      });
      const label = new Mesh(front, face);
      label.position.z = 0.004;
      body.castShadow = body.receiveShadow = label.receiveShadow = true;
      const group = new Group();
      group.add(body, label);
      group.rotation.y = slab.turn;
      this.world.add(group);
      return { slab, group, body, face, edge, lift: 0 };
    });
    this.addWires();
    this.addFloor();
  }

  private addWires(): void {
    const { slabs, wires } = this.graph;
    let first = 0;
    this.links = wires.map(({ parent, child }) => {
      const from = slabs[parent.slab];
      const to = slabs[child.slab];
      const apart = to.x - from.x;
      // Neighbours are joined side to side; slabs above each other by a loop on the right.
      const beside = Math.abs(apart) > SLAB_WIDTH;
      const leave = beside ? Math.sign(apart) : 1;
      const arrive = beside ? -leave : 1;
      const a = socket(from, parent.y, leave);
      const b = socket(to, child.y, arrive);
      const reach = beside ? Math.max(0.7, a.distanceTo(b) * 0.42) : 1.1;
      // A long wire passes behind the slabs in between.
      const behind = Math.abs(apart) > SLAB_WIDTH * 2 ? -2.6 : 0;
      const curve = new CubicBezierCurve3(
        a,
        new Vector3(a.x + leave * reach, a.y, a.z + behind),
        new Vector3(b.x + arrive * reach, b.y, b.z + behind),
        b,
      );
      const length = curve.getLength();
      const paint = new MeshStandardMaterial({
        color: WIRE,
        emissiveIntensity: 0.35,
        roughness: 0.35,
      });
      const tube = new Mesh(new TubeGeometry(curve, 56, 0.042, 10), paint);
      const plug = new Mesh(new SphereGeometry(0.095, 20, 14), paint);
      plug.position.copy(a);
      const tip = new Mesh(new ConeGeometry(0.115, 0.27, 20), paint);
      const way = curve.getTangent(1);
      tip.position.copy(b).addScaledVector(way, -0.12);
      tip.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way);
      tube.castShadow = tip.castShadow = plug.castShadow = true;
      this.world.add(tube, plug, tip);
      const drops = MathUtils.clamp(Math.round(length / 0.9), 2, 7);
      const link = { parent: parent.slab, child: child.slab, curve, length, paint, first, drops };
      first += drops;
      return link;
    });
    if (!first) return;
    this.drops = new InstancedMesh(
      new SphereGeometry(0.078, 14, 10),
      new MeshBasicMaterial({ color: '#ffffff' }),
      first,
    );
    this.drops.frustumCulled = false;
    this.world.add(this.drops);
  }

  private addFloor(): void {
    const { slabs } = this.graph;
    const low = Math.min(...slabs.map((s) => s.y - s.height / 2)) - 0.45;
    const high = Math.max(...slabs.map((s) => s.y + s.height / 2));
    const wide = Math.max(...slabs.map((s) => Math.abs(s.x))) + SLAB_WIDTH;
    const glow = document.createElement('canvas');
    glow.width = glow.height = 256;
    const pen = glow.getContext('2d')!;
    const fade = pen.createRadialGradient(128, 128, 0, 128, 128, 128);
    fade.addColorStop(0, '#d8d8d8');
    fade.addColorStop(0.5, '#707070');
    fade.addColorStop(0.8, '#1c1c1c');
    fade.addColorStop(1, '#000000');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 256, 256);
    const floor = new Mesh(
      new CircleGeometry(Math.max(wide * 1.1, 4.5), 64),
      new MeshStandardMaterial({
        color: '#2f55d8',
        alphaMap: new CanvasTexture(glow),
        transparent: true,
        roughness: 0.75,
        depthWrite: false,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.scale.y = 0.6;
    floor.position.y = low;
    floor.receiveShadow = true;
    this.world.add(floor);

    const span = Math.max(wide, (high - low) / 2) + 2.5;
    this.lamp.position.set(-span * 0.55, high + span * 1.1, span * 1.15);
    const { camera } = this.lamp.shadow;
    camera.left = camera.bottom = -span * 1.25;
    camera.right = camera.top = span * 1.25;
    camera.near = 0.5;
    camera.far = span * 5;
    camera.updateProjectionMatrix();
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.show(this.schema);
  }

  /** Works out how far back the camera must stand to see what is selected. */
  private aim(jump = false): void {
    const { slabs } = this.graph;
    if (!slabs.length) return;
    const { goal, now, camera, selected } = this;
    const corners = (selected === null ? slabs : [slabs[selected]]).flatMap(cornersOf);
    const middle = (pick: (p: Vector3) => number) =>
      (Math.min(...corners.map(pick)) + Math.max(...corners.map(pick))) / 2;
    goal.target.set(
      middle((p) => p.x),
      middle((p) => p.y) - (selected === null ? 0.12 : 0),
      middle((p) => p.z),
    );
    const up = Math.tan(MathUtils.degToRad(FIELD / 2));
    const across = up * camera.aspect;
    const view = selected === null ? START : goal;
    let distance = 0;
    for (const turn of [-SWING, 0, SWING]) {
      const back = direction(view.angle + turn, view.tilt);
      const right = new Vector3(0, 1, 0).cross(back).normalize();
      const top = back.clone().cross(right);
      for (const corner of corners) {
        const p = corner.clone().sub(goal.target);
        const near = p.dot(back);
        distance = Math.max(
          distance,
          Math.abs(p.dot(right)) / across + near,
          Math.abs(p.dot(top)) / up + near,
        );
      }
    }
    // A single small table should not fill the whole picture.
    distance = Math.max(selected === null ? distance * 1.04 : distance * 1.5, 10);
    goal.distance = distance * this.zoom;
    if (jump) {
      now.target.copy(goal.target);
      now.distance = goal.distance;
    }
    this.wake();
  }

  private wake(): void {
    if (this.frame || !this.onScreen || document.hidden) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private tick(time: number): void {
    this.frame = 0;
    if (!this.onScreen || document.hidden) return;
    const still = this.still.matches;
    const step = MathUtils.clamp((time - this.last) / 1000, 0, 0.05);
    this.last = time;
    this.clock += step;
    const ease = (speed: number) => (still ? 1 : 1 - Math.exp(-step * speed));
    this.moveCamera(ease);
    this.paint(ease(7), still);
    this.renderer.render(this.scene, this.camera);
    // Without motion every change is immediate, so one picture is enough.
    if (!still) this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  private moveCamera(ease: (speed: number) => number): void {
    const { now, goal, camera } = this;
    // The model sways while nobody is using it.
    const idle =
      !this.still.matches && !this.dragging && this.hovered === null && this.selected === null;
    this.swing += ((idle ? 1 : 0) - this.swing) * ease(2.5);
    now.angle += (goal.angle - now.angle) * ease(7);
    now.tilt += (goal.tilt - now.tilt) * ease(7);
    now.distance += (goal.distance - now.distance) * ease(5);
    now.target.lerp(goal.target, ease(5));
    const angle = now.angle + Math.sin(this.clock * 0.35) * SWING * this.swing;
    camera.position.copy(direction(angle, now.tilt)).multiplyScalar(now.distance).add(now.target);
    camera.lookAt(now.target);
  }

  private paint(ease: number, still: boolean): void {
    const lit = this.hovered ?? this.selected;
    const touches = (link: Link) => link.parent === lit || link.child === lit;
    const near = new Set(this.links.filter(touches).flatMap((l) => [l.parent, l.child]));
    this.pieces.forEach((piece, i) => {
      const { slab, group, face, edge } = piece;
      const goal = lit === null || i === lit || near.has(i) ? 1 : 0.4;
      const bright = MathUtils.lerp(face.color.r / FACE, goal, ease);
      face.color.setScalar(bright * FACE);
      face.emissiveIntensity = GLOW * bright;
      edge.color.copy(EDGE).multiplyScalar(bright);
      piece.lift = MathUtils.lerp(piece.lift, i === lit ? 0.4 : 0, ease);
      group.position.set(
        slab.x + Math.sin(slab.turn) * piece.lift,
        slab.y,
        slab.z + Math.cos(slab.turn) * piece.lift,
      );
    });
    const place = new Matrix4();
    for (const link of this.links) {
      const shown = lit === null || touches(link);
      link.paint.color.lerp(lit === null ? WIRE : shown ? WIRE_LIT : WIRE_DIM, ease);
      link.paint.emissive.copy(link.paint.color);
      for (let i = 0; i < link.drops; i++) {
        const moved = still ? 0.5 / link.drops : (this.clock * 0.75) / link.length;
        const at = (i / link.drops + moved) % 1;
        // Small at both ends, so drops seem to leave one slab and enter the other.
        const size = shown ? Math.min(1, Math.min(at, 1 - at) * 9) : 0.001;
        place.makeScale(size, size, size).setPosition(link.curve.getPoint(at));
        this.drops!.setMatrixAt(link.first + i, place);
      }
    }
    if (this.drops) this.drops.instanceMatrix.needsUpdate = true;
  }
}

function direction(angle: number, tilt: number): Vector3 {
  return new Vector3(
    Math.sin(angle) * Math.cos(tilt),
    Math.sin(tilt),
    Math.cos(angle) * Math.cos(tilt),
  );
}

/** The point on a slab's left or right edge at a given height. */
function socket(slab: Slab, y: number, side: number): Vector3 {
  const out = (side * SLAB_WIDTH) / 2;
  return new Vector3(
    slab.x + Math.cos(slab.turn) * out,
    slab.y + y,
    slab.z - Math.sin(slab.turn) * out - DEPTH / 2,
  );
}

function cornersOf(slab: Slab): Vector3[] {
  return [-1.04, 1.04].flatMap((side) =>
    [-0.5, 0.5].map((end) => socket(slab, end * slab.height, side)),
  );
}

function roundedOblong(width: number, height: number, r: number): Shape {
  const x = width / 2 - r;
  const y = height / 2 - r;
  return new Shape()
    .absarc(x, -y, r, -Math.PI / 2, 0, false)
    .absarc(x, y, r, 0, Math.PI / 2, false)
    .absarc(-x, y, r, Math.PI / 2, Math.PI, false)
    .absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
}
