import {
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ACCENTS, Subject } from './stages';

export interface StageObject {
  root: Group;
  /** Half the width it needs. Every object is about 2.4 high and stands at -1. */
  reach: number;
  /** Half the height it needs, when it comes close to the viewer. */
  tall?: number;
  /** Puts the parts where they are at this many seconds. Time 0 is the still picture. */
  pose(time: number): void;
}

const { smoothstep } = MathUtils;
const paints = new Map<string, MeshStandardMaterial>();
/** Satin paint, shared by everything of one colour. */
function paint(color: string): MeshStandardMaterial {
  let material = paints.get(color);
  if (!material)
    paints.set(color, (material = new MeshStandardMaterial({ color, roughness: 0.42 })));
  return material;
}
/** Not quite white, so that it stands out on white cards. */
const WHITE = '#dde5fb';
const PALE = '#b3c4f3';
const STEEL = '#8fa3d6';
const NAVY = '#1d3170';

function add(parent: Group, shape: BufferGeometry, color: string): Mesh {
  const mesh = new Mesh(shape, paint(color));
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w: number, h: number, d: number, round = 0.05) =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(round, Math.min(w, h, d) / 2.05));

/** The objects live as long as the app, so nothing here is ever thrown away. */
export function makeObject(subject: Subject): StageObject {
  return MAKERS[subject]();
}

const MAKERS: Record<Subject, () => StageObject> = {
  register: tables,
  generate: () => assembler(1.9, 2),
  assemble: () => assembler(3.6, 4),
  utility: balance,
  privacy: shield,
  publish: shelf,
};

/** Table slabs in a stack. */
function tables(): StageObject {
  const root = new Group();
  const slabs = [ACCENTS.register, PALE, WHITE].map((color, i) => {
    const slab = new Group();
    add(slab, box(2, 0.22, 1.5, 0.08), color);
    slab.rotation.y = [0.12, -0.1, 0.04][i];
    root.add(slab);
    return slab;
  });
  const top = slabs[2];
  add(top, box(1.84, 0.05, 0.32, 0.02), ACCENTS.register).position.set(0, 0.12, -0.5);
  for (let row = 0; row < 2; row++)
    for (let column = 0; column < 3; column++)
      add(top, box(0.5, 0.05, 0.26, 0.02), column ? PALE : STEEL).position.set(
        (column - 1) * 0.62,
        0.12,
        -0.06 + row * 0.42,
      );
  return {
    root,
    reach: 1.45,
    pose: (time) =>
      slabs.forEach((slab, i) => {
        slab.position.y = -0.8 + i * (0.5 + 0.06 * Math.sin(time * 1.1));
      }),
  };
}

/** Loose blocks go into a frame, and joined blocks come out. */
function assembler(length: number, batches: number): StageObject {
  const root = new Group();
  root.rotation.y = 0.06;
  add(root, box(length * 2, 0.14, 1.3, 0.06), WHITE).position.y = -0.92;
  add(root, box(length * 2 - 0.3, 0.05, 0.9, 0.02), PALE).position.y = -0.84;

  const frame = rounded(1.5, 1.7, 0.26);
  frame.holes.push(new Path(rounded(1.02, 1.22, 0.14).getPoints(8)));
  const gate = add(
    root,
    new ExtrudeGeometry(frame, {
      depth: 0.3,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 3,
    }),
    ACCENTS.generate,
  );
  gate.rotation.y = Math.PI / 2;
  gate.position.set(-0.15, -0.02, 0);

  const cube = box(0.32, 0.32, 0.32, 0.04);
  const layer = box(0.56, 0.18, 0.56, 0.04);
  const runs = Array.from({ length: batches }, () => {
    const loose = new Group();
    const joined = new Group();
    [STEEL, NAVY, PALE].forEach((color, i) => {
      add(loose, cube, color).position.set((i - 1) * 0.2, 0, (i - 1) * 0.34);
      add(joined, layer, [ACCENTS.generate, WHITE, '#9d7bea'][i]).position.y = i * 0.185;
    });
    root.add(loose, joined);
    return { loose, joined };
  });
  const end = length - 0.4;
  return {
    root,
    reach: length * 1.02 + 0.1,
    tall: 1.16 + length * 0.16,
    pose: (time) =>
      runs.forEach(({ loose, joined }, i) => {
        // Each batch travels the whole line, and starts again at the left.
        const at = (time * 0.11 + (i + 0.36) / batches) % 1;
        const x = MathUtils.lerp(-end, end, at);
        const grow = smoothstep(at, 0, 0.06) * (1 - smoothstep(at, 0.94, 1));
        loose.visible = x < 0;
        joined.visible = x >= 0;
        loose.position.set(x, -0.67, 0);
        joined.position.set(x, -0.72, 0);
        loose.scale.setScalar(Math.max(grow, 0.001));
        // The loose blocks draw together on their way in.
        loose.scale.z *= 1 - 0.45 * smoothstep(at, 0.2, 0.5);
        joined.scale.setScalar(Math.max(grow, 0.001));
      }),
  };
}

/** Real and synthetic data on a pair of scales. */
function balance(): StageObject {
  const root = new Group();
  add(root, new CylinderGeometry(0.62, 0.7, 0.14, 48), WHITE).position.y = -0.92;
  add(root, new CylinderGeometry(0.4, 0.46, 0.1, 48), ACCENTS.utility).position.y = -0.8;
  add(root, new CylinderGeometry(0.075, 0.1, 1.55, 24), WHITE).position.y = -0.02;
  const beam = new Group();
  beam.position.y = 0.8;
  root.add(beam);
  add(beam, box(2.3, 0.12, 0.17, 0.05), ACCENTS.utility);
  add(beam, new SphereGeometry(0.16, 32, 20), WHITE);
  const pans = [-1, 1].map((side) => {
    const pan = new Group();
    const dish = new CylinderGeometry(0.46, 0.36, 0.1, 48);
    add(pan, dish, WHITE).position.y = -0.92;
    for (const lean of [-1, 1]) {
      const rod = add(pan, new CylinderGeometry(0.03, 0.03, 0.95, 10), STEEL);
      rod.position.set(lean * 0.19, -0.45, 0);
      rod.rotation.z = lean * 0.41;
    }
    const colors = side < 0 ? [NAVY, STEEL] : [ACCENTS.utility, '#6cc3c9'];
    colors.forEach((color, i) => {
      add(pan, box(0.4, 0.19, 0.4, 0.04), color).position.y = -0.77 + i * 0.2;
    });
    root.add(pan);
    return { pan, side };
  });
  return {
    root,
    reach: 1.75,
    pose: (time) => {
      const lean = 0.07 * Math.sin(time * 0.9 + 0.5);
      beam.rotation.z = lean;
      for (const { pan, side } of pans)
        pan.position.set(side * 1.06 * Math.cos(lean), 0.8 + side * 1.06 * Math.sin(lean), 0);
    },
  };
}

/** A shield of three layers. */
function shield(): StageObject {
  const root = new Group();
  const outline = (size: number) =>
    new Shape()
      .moveTo(0, 0.98 * size)
      .bezierCurveTo(0.28 * size, 0.84 * size, 0.56 * size, 0.76 * size, 0.84 * size, 0.74 * size)
      .bezierCurveTo(0.9 * size, -0.1 * size, 0.62 * size, -0.66 * size, 0, -0.98 * size)
      .bezierCurveTo(
        -0.62 * size,
        -0.66 * size,
        -0.9 * size,
        -0.1 * size,
        -0.84 * size,
        0.74 * size,
      )
      .bezierCurveTo(-0.56 * size, 0.76 * size, -0.28 * size, 0.84 * size, 0, 0.98 * size);
  const layers = [NAVY, ACCENTS.privacy, WHITE].map((color, i) => {
    const layer = new Group();
    add(
      layer,
      new ExtrudeGeometry(outline([1, 0.92, 0.8][i]), {
        depth: 0.1,
        bevelSize: 0.04,
        bevelThickness: 0.04,
        bevelSegments: 4,
        curveSegments: 24,
      }),
      color,
    );
    root.add(layer);
    return layer;
  });
  const tick = new CatmullRomCurve3(
    [new Vector3(-0.32, 0.02, 0), new Vector3(-0.07, -0.22, 0), new Vector3(0.34, 0.3, 0)],
    false,
    'catmullrom',
    0.02,
  );
  add(layers[2], new TubeGeometry(tick, 40, 0.09, 12), ACCENTS.privacy).position.z = 0.15;
  for (const end of [0, 1]) {
    const cap = add(layers[2], new SphereGeometry(0.09, 16, 12), ACCENTS.privacy);
    cap.position.copy(tick.getPoint(end)).setZ(0.15);
  }
  return {
    root,
    reach: 1.35,
    pose: (time) =>
      layers.forEach((layer, i) => {
        layer.position.z = (i - 1) * (0.34 + 0.07 * Math.sin(time * 1.1)) - 0.05;
      }),
  };
}

/** Sealed boxes on a shelf. */
function shelf(): StageObject {
  const root = new Group();
  for (const side of [-1, 1])
    add(root, box(0.1, 1.9, 0.86), WHITE).position.set(side * 1.1, -0.04, 0);
  for (const y of [-0.94, -0.1, 0.86]) add(root, box(2.2, 0.1, 0.86), WHITE).position.y = y;
  add(root, box(2.1, 1.8, 0.05), PALE).position.set(0, -0.04, -0.38);
  const boxes = [0, 1, 2, 3, 4].map((i) => {
    const item = new Group();
    add(
      item,
      box(0.54, 0.54, 0.56, 0.04),
      [ACCENTS.publish, '#6f8fe8', STEEL, '#6f8fe8', ACCENTS.publish][i],
    );
    add(item, box(0.18, 0.56, 0.58, 0.02), WHITE);
    const upper = i < 3;
    item.position.set(upper ? (i - 1) * 0.66 : -0.66 + (i - 3) * 0.66, upper ? 0.22 : -0.61, 0.04);
    root.add(item);
    return item;
  });
  return {
    root,
    reach: 1.5,
    pose: (time) => {
      // The last box waits in front of its place, then goes in.
      boxes[4].position.z = 0.04 + 0.5 * (0.5 + 0.5 * Math.cos(time * 0.8));
    },
  };
}

function rounded(width: number, height: number, r: number): Shape {
  const x = width / 2 - r;
  const y = height / 2 - r;
  return new Shape()
    .absarc(x, -y, r, -Math.PI / 2, 0, false)
    .absarc(x, y, r, 0, Math.PI / 2, false)
    .absarc(-x, y, r, Math.PI / 2, Math.PI, false)
    .absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
}
