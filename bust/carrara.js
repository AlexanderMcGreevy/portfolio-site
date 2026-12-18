import { SRGBColorSpace, TextureLoader } from 'three';

const bust = new URL('./model/bust.glb', import.meta.url);
const texture = new URL('./model/carrara-satin.jpg', import.meta.url);

// The satin texture follows the original bust's UV atlas. Other scans need their own maps.
export async function loadCarraraSatin(model) {
  const url = new URL(model, document.baseURI);
  if (url.origin !== bust.origin || url.pathname !== bust.pathname) return null;
  try {
    const map = await new TextureLoader().loadAsync(texture.href);
    map.flipY = false; // glTF texture coordinates
    map.colorSpace = SRGBColorSpace;
    map.name = 'CarraraSatin';
    return map;
  } catch (error) {
    console.warn('Carrara Satin unavailable, using procedural marble.', error);
    return null;
  }
}
