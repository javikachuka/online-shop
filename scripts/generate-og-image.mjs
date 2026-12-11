// Genera la imagen Open Graph por defecto del sitio: public/imgs/og-default.png
//
// Uso:  npm run og:generate
//
// Para cambiar el texto de la imagen no hace falta tocar el SVG: editá BRAND /
// TAGLINE y volvé a correr el comando. El texto es genérico a propósito (no dice
// "accesorios"), así la misma imagen sirve si mañana se venden celulares u otro
// tipo de productos.

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const BRAND = "iOS Pro";
const TAGLINE = "Tienda oficial";

const WIDTH = 1200;
const HEIGHT = 630;
const FONT = `'Segoe UI', Arial, Helvetica, sans-serif`;

const here = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(here, "../public/imgs/og-default.png");

// Fondo blanco y texto negro, para que el preview se lea en WhatsApp, Instagram
// y Google sin depender de una foto de producto.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#ffffff" />
  <text x="${WIDTH / 2}" y="315" text-anchor="middle" font-family="${FONT}" font-size="150" font-weight="700" letter-spacing="-2" fill="#000000">${BRAND}</text>
  <rect x="${WIDTH / 2 - 130}" y="352" width="260" height="6" fill="#000000" />
  <text x="${WIDTH / 2}" y="432" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="400" letter-spacing="1" fill="#111111">${TAGLINE}</text>
</svg>`;

await mkdir(dirname(outputPath), { recursive: true });

const info = await sharp(Buffer.from(svg))
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

console.log(`OK ${outputPath} → ${info.width}x${info.height} (${info.size} bytes)`);
