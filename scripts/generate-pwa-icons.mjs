import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const src = path.join(root, "public/media/brand/channel-avatar.jpg");
const out = path.join(root, "public/pwa");
fs.mkdirSync(out, { recursive: true });

const input = await sharp(src).resize(512, 512, { fit: "cover" }).png().toBuffer();

for (const size of [192, 512]) {
  await sharp(input)
    .resize(size, size)
    .png()
    .toFile(path.join(out, `icon-${size}.png`));

  const pad = Math.round(size * 0.1);
  const inner = size - pad * 2;
  const resized = await sharp(input).resize(inner, inner).png().toBuffer();
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 7, g: 11, b: 20, alpha: 1 },
    },
  })
    .composite([{ input: resized, left: pad, top: pad }])
    .png()
    .toFile(path.join(out, `maskable-${size}.png`));
}

await sharp(input)
  .resize(180, 180)
  .png()
  .toFile(path.join(out, "apple-touch-icon.png"));

console.log("PWA icons:", fs.readdirSync(out).join(", "));
