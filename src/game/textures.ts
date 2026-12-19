import * as THREE from 'three';
import grass from '../assets/tex/grass.jpg';
import dirt from '../assets/tex/dirt.jpg';
import sand from '../assets/tex/sand.jpg';
import snow from '../assets/tex/snow.jpg';
import rock from '../assets/tex/rock.jpg';
import stone from '../assets/tex/stone.jpg';
import plaster from '../assets/tex/plaster.jpg';
import wood from '../assets/tex/wood.jpg';
import roof from '../assets/tex/roof.jpg';
import thatch from '../assets/tex/thatch.jpg';
import cobble from '../assets/tex/cobble.jpg';
import metal from '../assets/tex/metal.jpg';
import water from '../assets/tex/water.jpg';

// Textures: CC0 scans from Poly Haven (polyhaven.com) + water normals from the three.js GitHub examples.
const FILES: Record<string, string> = { grass, dirt, sand, snow, rock, stone, plaster, wood, roof, thatch, cobble, metal, water };
export const TEX: Record<string, THREE.Texture> = {};

export function loadTextures(onProgress?: (p: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader();
  const names = Object.keys(FILES);
  let done = 0;
  return Promise.all(
    names.map(
      (n) =>
        new Promise<void>((res) => {
          loader.load(
            FILES[n],
            (t) => {
              t.wrapS = t.wrapT = THREE.RepeatWrapping;
              t.colorSpace = n === 'water' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
              t.anisotropy = 8;
              TEX[n] = t;
              done++;
              onProgress?.(done / names.length);
              res();
            },
            undefined,
            () => {
              const c = document.createElement('canvas');
              c.width = c.height = 4;
              const x = c.getContext('2d')!;
              x.fillStyle = '#888';
              x.fillRect(0, 0, 4, 4);
              const t = new THREE.CanvasTexture(c);
              t.wrapS = t.wrapT = THREE.RepeatWrapping;
              TEX[n] = t;
              done++;
              res();
            }
          );
        })
    )
  ).then(() => undefined);
}
