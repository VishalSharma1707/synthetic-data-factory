import { Group, Mesh, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ACCENTS, STAGES } from './stages';

/** A raised road with one plinth per stage, each edged in the colour of its stage. */
export function pathTiles(wide: number): { root: Group; dispose(): void } {
  const root = new Group();
  const parts: { dispose(): void }[] = [];
  const block = (w: number, h: number, d: number, color: string) => {
    const shape = new RoundedBoxGeometry(w, h, d, 3, Math.min(h / 2.1, 0.06));
    const paint = new MeshStandardMaterial({ color, roughness: 0.55 });
    const mesh = new Mesh(shape, paint);
    mesh.castShadow = mesh.receiveShadow = true;
    parts.push(shape, paint);
    root.add(mesh);
    return mesh;
  };
  const step = wide / STAGES.length;
  STAGES.forEach((stage, i) => {
    const x = (i + 0.5) * step - wide / 2;
    block(2.1, 0.17, 1.8, ACCENTS[stage]).position.set(x, -0.94, 0);
    block(1.9, 0.06, 1.6, '#e9eefd').position.set(x, -0.84, 0);
    if (i) block(step - 2, 0.1, 0.5, '#9db1ec').position.set(x - step / 2, -0.96, 0);
  });
  return { root, dispose: () => parts.forEach((part) => part.dispose()) };
}
