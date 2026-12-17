import {
  AmbientLight,
  Camera,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeObject, StageObject } from './objects';
import { pathTiles } from './path';
import { STAGES, Subject } from './stages';

/** Where the objects are seen from: a little from the left and from above. */
const VIEW = direction(-0.5, 0.36);
const FIELD = 22;

/**
 * Draws everything 3D with one WebGL context, because browsers allow only a few. Pictures are
 * copied to ordinary canvases, so a page can show as many as it likes.
 */
export class Studio {
  readonly environment: Texture;
  private readonly renderer = new WebGLRenderer({ antialias: true, alpha: true });
  private readonly size = { width: 1, height: 1 };
  private readonly losses = new Set<() => void>();
  private readonly objects = new Map<Subject, StageObject>();
  /** Finished pictures, by subject and size. */
  private readonly stills = new Map<string, HTMLCanvasElement>();

  private readonly scene = new Scene();
  private readonly table = new Group();
  private readonly camera = new PerspectiveCamera(FIELD, 1, 0.1, 100);
  private readonly lamp = new DirectionalLight('#ffffff', 2.3);

  constructor() {
    const { renderer, scene, lamp } = this;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.setScissorTest(true);
    renderer.domElement.addEventListener('webglcontextlost', () => {
      this.losses.forEach((tell) => tell());
      this.losses.clear();
    });
    const maker = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.environment = maker.fromScene(room, 0.05).texture;
    room.dispose();
    maker.dispose();

    scene.environment = this.environment;
    scene.environmentIntensity = 0.5;
    lamp.position.set(-3.5, 7, 5);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.radius = 5;
    lamp.shadow.normalBias = 0.02;
    const rim = new DirectionalLight('#9db2ff', 1.1);
    rim.position.set(5, 2, -6);
    const floor = new Mesh(new PlaneGeometry(60, 12), shadowOnly());
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1;
    floor.receiveShadow = true;
    scene.add(this.table, floor, lamp, lamp.target, rim, new AmbientLight('#e3e9ff', 0.5));
  }

  /** Tells a view that the browser took the 3D context away. Returns how to stop listening. */
  onLoss(tell: () => void): () => void {
    this.losses.add(tell);
    return () => this.losses.delete(tell);
  }

  get sharpness(): number {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  /** Draws a scene into an ordinary canvas of the given size in CSS pixels. */
  draw(scene: Scene, camera: Camera, canvas: HTMLCanvasElement, width: number, height: number) {
    // At least 1.5, so that small labels stay crisp on ordinary screens.
    const ratio = Math.min(Math.max(devicePixelRatio, 1.5), 2);
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (!w || !h) return;
    const { renderer, size } = this;
    if (w > size.width || h > size.height) {
      // Only ever grows: changing the size for every picture would be slow.
      size.width = Math.max(w, size.width);
      size.height = Math.max(h, size.height);
      renderer.setSize(size.width, size.height, false);
    }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.render(scene, camera);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const pen = canvas.getContext('2d')!;
    pen.clearRect(0, 0, w, h);
    pen.drawImage(renderer.domElement, 0, size.height - h, w, h, 0, 0, w, h);
  }

  /** One object at one moment. Without a time it is the still picture, which is kept. */
  picture(
    subject: Subject,
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    time?: number,
  ) {
    if (time !== undefined) return this.drawObject(subject, canvas, width, height, time);
    const key = `${subject} ${width} ${height} ${devicePixelRatio}`;
    copy(
      this.still(key, (still) => this.drawObject(subject, still, width, height, 0)),
      canvas,
    );
  }

  /** The five objects on one path. Each stands in the middle of its own fifth of the width. */
  path(canvas: HTMLCanvasElement, width: number, height: number): void {
    const key = `path ${width} ${height} ${devicePixelRatio}`;
    copy(
      this.still(key, (still) => {
        const tall = 2.75;
        const wide = (tall * width) / height;
        const camera = new OrthographicCamera(-wide / 2, wide / 2, tall / 2, -tall / 2, 0.1, 100);
        camera.position.copy(direction(0, 0.36)).multiplyScalar(30);
        camera.lookAt(0, 0, 0);
        const road = pathTiles(wide);
        const places = STAGES.map((stage, i) => {
          const place = new Group();
          const object = this.object(stage);
          object.pose(0);
          place.add(object.root);
          place.position.set(((i + 0.5) / STAGES.length - 0.5) * wide, 0.02, 0);
          place.scale.setScalar(0.8);
          place.rotation.y = 0.5;
          return place;
        });
        this.table.add(road.root, ...places);
        this.light(wide / 2);
        this.draw(this.scene, camera, still, width, height);
        places.forEach((place) => place.clear());
        this.table.clear();
        road.dispose();
      }),
      canvas,
    );
  }

  private drawObject(
    subject: Subject,
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    time: number,
  ): void {
    const object = this.object(subject);
    object.pose(time);
    this.table.add(object.root);
    const { camera } = this;
    camera.aspect = width / height;
    const up = Math.tan(MathUtils.degToRad(FIELD / 2));
    const tall = object.tall ?? 1.28;
    const far = Math.max(tall / up, object.reach / (up * camera.aspect));
    camera.position.copy(VIEW).multiplyScalar(far + 0.6);
    camera.lookAt(0, (1.2 - tall) * 0.6, 0);
    camera.updateProjectionMatrix();
    this.light(object.reach + 1);
    this.draw(this.scene, camera, canvas, width, height);
    this.table.clear();
  }

  private light(reach: number): void {
    const { camera } = this.lamp.shadow;
    camera.left = -reach - 1;
    camera.right = reach + 1;
    camera.bottom = -3;
    camera.top = 3;
    camera.updateProjectionMatrix();
  }

  private object(subject: Subject): StageObject {
    let object = this.objects.get(subject);
    if (!object) this.objects.set(subject, (object = makeObject(subject)));
    return object;
  }

  private still(key: string, draw: (canvas: HTMLCanvasElement) => void): HTMLCanvasElement {
    let still = this.stills.get(key);
    if (!still) {
      still = document.createElement('canvas');
      draw(still);
      // Sizes change while a window is being dragged; only the recent ones are worth keeping.
      if (this.stills.size > 30) this.stills.delete(this.stills.keys().next().value!);
      this.stills.set(key, still);
    }
    return still;
  }
}

function copy(from: HTMLCanvasElement, to: HTMLCanvasElement): void {
  to.width = from.width;
  to.height = from.height;
  if (from.width && from.height) to.getContext('2d')!.drawImage(from, 0, 0);
}

/** A floor that shows nothing but shadows, so it has no edge on any background. */
export function shadowOnly(): ShadowMaterial {
  return new ShadowMaterial({ color: '#14267a', opacity: 0.26 });
}

/** The unit vector from the middle of a scene to a camera at these angles. */
export function direction(angle: number, tilt: number): Vector3 {
  return new Vector3(
    Math.sin(angle) * Math.cos(tilt),
    Math.sin(tilt),
    Math.cos(angle) * Math.cos(tilt),
  );
}
