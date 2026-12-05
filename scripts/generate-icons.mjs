import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

const iconSvg = (padding = 0) => {
  const inner = 64 - padding * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="tile" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0A4A37"/>
      <stop offset="1" stop-color="#04241C"/>
    </linearGradient>
    <linearGradient id="arrow" x1="18" y1="22" x2="47" y2="44" gradientUnits="userSpaceOnUse">
      <stop stop-color="#9AF0C8"/>
      <stop offset="1" stop-color="#3ED49C"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" fill="#04241C"/>
  <g transform="translate(${padding} ${padding}) scale(${inner / 64})">
    <rect x="1" y="1" width="62" height="62" rx="17" fill="url(#tile)"/>
    <rect x="1.75" y="1.75" width="60.5" height="60.5" rx="16.25" stroke="#0E5B45" stroke-opacity="0.55" stroke-width="1.5"/>
    <path d="M17 25.5 H40.5 L35 20.5" stroke="url(#arrow)" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M47 38.5 H23.5 L29 43.5" stroke="#F4FFFB" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="32" cy="32" r="2.4" fill="#9AF0C8" fill-opacity="0.9"/>
  </g>
</svg>`;
};

const targets = [
  { name: "icon-192.png", size: 192, svg: iconSvg(1) },
  { name: "icon-512.png", size: 512, svg: iconSvg(1) },
  { name: "icon-maskable-512.png", size: 512, svg: iconSvg(6) },
  { name: "apple-touch-icon.png", size: 180, svg: iconSvg(1) },
];

for (const target of targets) {
  await sharp(Buffer.from(target.svg)).resize(target.size, target.size).png().toFile(
    path.join(outDir, target.name)
  );
  console.log(`generated public/icons/${target.name}`);
}
