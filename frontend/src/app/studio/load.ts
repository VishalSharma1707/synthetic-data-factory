import type { Studio } from './studio';

let studio: Promise<Studio | null> | undefined;

/** The one studio of this app, fetched on first use. Null when the browser cannot draw in 3D. */
export function loadStudio(): Promise<Studio | null> {
  return (studio ??= open());
}

async function open(): Promise<Studio | null> {
  if (!hasWebGl()) return null;
  try {
    const { Studio } = await import('./studio');
    return new Studio();
  } catch (error) {
    console.error(error);
    return null;
  }
}

function hasWebGl(): boolean {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!context;
}
