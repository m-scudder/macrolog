// Generates PNG app icons from public/icon.svg. Run: node scripts/make-icons.mjs
import sharp from "sharp";
import { mkdir, readFile } from "node:fs/promises";

const svg = await readFile(new URL("../public/icon.svg", import.meta.url));
const out = new URL("../public/icons/", import.meta.url);
await mkdir(out, { recursive: true });

const plain = [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
];
for (const [name, size] of plain) {
  await sharp(svg).resize(size, size).png().toFile(new URL(name, out).pathname);
}

// Maskable: full-bleed background, artwork inside the 80% safe zone.
const inner = await sharp(svg).resize(410, 410).png().toBuffer();
await sharp({
  create: { width: 512, height: 512, channels: 4, background: "#1f6f4a" },
})
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile(new URL("icon-maskable-512.png", out).pathname);

console.log("Icons written to public/icons/");
