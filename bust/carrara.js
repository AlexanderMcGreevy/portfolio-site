import { ImageBitmapLoader, SRGBColorSpace, Texture } from 'three';

// The compressed bust (same surface and bounds as model/bust.glb, without its unused photo) and its marble.
// The model comes from scripts/shrink-bust.mjs; the marble is model/carrara-satin.jpg resized to 2048 px wide and saved as
// WebP (Pillow, method 6). Hashed names, so browsers keep them for good.
export const BUST = new URL('../assets/cache/models/bust-2d0e5b18ba8b.glb', import.meta.url);
const SATIN = new URL('../assets/cache/models/carrara-satin-35076d5608f4.webp', import.meta.url);

// The satin texture follows the original bust's UV atlas. Other scans need their own maps.
// Decoded off the main thread: a plain image is decoded when it's uploaded, which froze the page.
export async function loadCarraraSatin(model) {
  const url = new URL(model, document.baseURI);
  if (url.href !== BUST.href && !url.pathname.endsWith('/bust/model/bust.glb')) return null;
  try {
    const map = new Texture(await new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(SATIN.href));
    map.flipY = false; // glTF texture coordinates
    map.colorSpace = SRGBColorSpace;
    map.name = 'CarraraSatin';
    map.needsUpdate = true;
    return map;
  } catch (error) {
    console.warn('Carrara Satin unavailable, using procedural marble.', error);
    return null;
  }
}
