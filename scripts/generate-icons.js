// Generate tab bar icons from Remix Icon SVGs using sharp
// Source: Remix Icon v4.6.0 (MIT License) — https://remixicon.com
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const BASE = __dirname + '/..';
const ICONS_DIR = path.join(BASE, 'node_modules/remixicon/icons');
const OUT_DIR = path.join(BASE, 'images/tabbar');
const SIZE = 81;
const PADDING = 12; // padding around the icon

const TEAL  = '#0d9488'; // active/selected
const SLATE = '#9099a8'; // inactive/unselected

// Icon definitions: [filename, category]
const icons = [
  { name: 'home',    file: 'Buildings/home-4-fill.svg' },
  { name: 'order',   file: 'Document/file-list-3-fill.svg' },
  { name: 'project', file: 'Document/folder-4-fill.svg' },
  { name: 'cost',    file: 'Finance/money-cny-circle-fill.svg' },
];

async function generateIcon(svgPath, color, outPath) {
  let svg = fs.readFileSync(svgPath, 'utf-8');
  // Replace currentColor with the target color
  svg = svg.replace(/fill="currentColor"/g, `fill="${color}"`);

  const iconSize = SIZE - PADDING * 2;

  await sharp(Buffer.from(svg))
    .resize(iconSize, iconSize)
    .extend({
      top: PADDING,
      bottom: PADDING,
      left: PADDING,
      right: PADDING,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png()
    .toFile(outPath);

  return fs.statSync(outPath).size;
}

async function main() {
  for (const { name, file } of icons) {
    const svgPath = path.join(ICONS_DIR, file);

    // Active (teal)
    const activePath = path.join(OUT_DIR, `${name}-selected.png`);
    const activeSize = await generateIcon(svgPath, TEAL, activePath);
    console.log(`  OK  ${name}-selected.png  (${activeSize} bytes)`);

    // Inactive (slate)
    const inactivePath = path.join(OUT_DIR, `${name}.png`);
    const inactiveSize = await generateIcon(svgPath, SLATE, inactivePath);
    console.log(`  OK  ${name}.png  (${inactiveSize} bytes)`);
  }
  console.log(`\nDone — 8 icons in ${OUT_DIR}`);
}

main().catch(e => { console.error(e); process.exit(1); });
