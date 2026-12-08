import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { after } from "next/server";
import sharp from "sharp";
import { getDb, queryAll } from "@/lib/db";
import { CACHE_DIR, cacheFilePath, fetchLittleSkinFace, fetchMinotarFace, placeholderFace, writeCache } from "@/lib/player-avatar";

const tileSize = 20;
const lifetime = 5 * 60_000;
type Mosaic = { wide: Buffer; narrow: Buffer; plainWide: Buffer; plainNarrow: Buffer; total: number; missing: string[] };

let cached: { expires: number; mosaic: Mosaic } | undefined;
let building: Promise<Mosaic> | undefined;
let filling = false;
let nextFill = 0;

type Tile = { name: string; image: Buffer };

function escapeXml(text: string) {
  return text.replace(/[\u0000-\u001f\ufffe\uffff]/g, "").replace(/[&<>]/g, char =>
    char === "&" ? "&amp;" : char === "<" ? "&lt;" : "&gt;");
}

async function compose(tiles: Tile[], ratio: number) {
  const cellWidth = 46;
  const cellHeight = 38;
  const columns = Math.max(1, Math.min(tiles.length, Math.ceil(Math.sqrt(tiles.length * ratio))));
  const rows = Math.max(1, Math.ceil(tiles.length / columns));
  const width = columns * cellWidth;
  const height = rows * cellHeight;
  const positions = tiles.map((tile, index) => {
    const row = Math.floor(index / columns);
    const tilesInRow = Math.min(columns, tiles.length - row * columns);
    const x = ((columns - tilesInRow) * cellWidth) / 2 + (index % columns) * cellWidth;
    return { tile, x, y: row * cellHeight };
  });
  const faces = positions.length ? await sharp({
    create: { width, height, channels: 4, background: "#00000000" },
  }).composite(positions.map(({ tile, x, y }) => ({
    input: tile.image, left: x + (cellWidth - tileSize) / 2, top: y + 4,
  }))).webp({ quality: 85 }).toBuffer() : null;
  const frames = positions.map(({ x, y }) =>
    `<rect x="${x}" y="${y + 1}" width="44" height="36" rx="1" fill="#343127" stroke="#6d624d" />`).join("");
  const labels = positions.map(({ tile, x, y }) => {
    const name = escapeXml(tile.name);
    const units = [...tile.name].reduce((count, char) => count + (/[^\x00-\x7f]/.test(char) ? 1 : 0.62), 0);
    const fit = units * 8 > 39 ? ' textLength="39" lengthAdjust="spacingAndGlyphs"' : "";
    return `<text x="${x + 22}" y="${y + 33}"${fit}>${name}</text>`;
  }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${frames}${faces ? `<image href="data:image/webp;base64,${faces.toString("base64")}" width="${width}" height="${height}" />` : ""}<g fill="#ede2cc" font-family="Arial, sans-serif" font-size="8" text-anchor="middle">${labels}</g></svg>`);
}

async function composePlain(tiles: Tile[], ratio: number) {
  const step = tileSize + 1;
  const columns = Math.max(1, Math.min(tiles.length, Math.ceil(Math.sqrt(tiles.length * ratio))));
  const rows = Math.max(1, Math.ceil(tiles.length / columns));
  return sharp({
    create: { width: columns * step - 1, height: rows * step - 1, channels: 4, background: "#292820" },
  }).composite(tiles.map(({ image }, index) => ({
    input: image,
    left: (index % columns) * step,
    top: Math.floor(index / columns) * step,
  }))).webp({ quality: 80 }).toBuffer();
}

async function buildMosaic(): Promise<Mosaic> {
  const db = await getDb();
  const members = queryAll(db, `
    SELECT COALESCE(NULLIF(TRIM(u.littleskin_id), ''), NULLIF(TRIM(p.minecraft_username), ''), '') AS name
    FROM profiles p JOIN users u ON u.id = p.user_id WHERE u.deleted_at IS NULL ORDER BY u.id
  `);
  const fallback = await placeholderFace(tileSize);
  const files = await readdir(CACHE_DIR).catch(() => [] as string[]);
  const avatarFiles = new Map<string, { file: string; size: number }>();
  for (const file of files) {
    const match = /^(.+_v5_)(\d+)\.png$/.exec(file);
    if (!match) continue;
    const [, key, resolution] = match;
    const size = Number(resolution);
    const previous = avatarFiles.get(key);
    if (!previous || Math.abs(size - 64) < Math.abs(previous.size - 64)) avatarFiles.set(key, { file, size });
  }
  const missing = new Set<string>();
  const tiles: Tile[] = [];
  const seen = new Set<string>();
  for (const member of members) {
    const name = String(member.name).trim().replace(/^LS_/i, "").trim();
    const normalized = name.toLowerCase();
    if (!name || seen.has(normalized)) continue;
    seen.add(normalized);
    const key = basename(cacheFilePath(name, tileSize), `${tileSize}.png`);
    const entry = avatarFiles.get(key);
    if (name && entry) {
      try {
        const avatar = await readFile(join(CACHE_DIR, entry.file));
        const image = await sharp(avatar).resize(tileSize, tileSize, { kernel: "nearest" }).png().toBuffer();
        tiles.push({ name, image });
        continue;
      } catch { /* 尝试从上游重新读取损坏的头像。 */ }
    }
    if (name && name !== "Steve" && name !== "Alex") missing.add(name);
    tiles.push({ name, image: fallback });
  }

  const [wide, narrow, plainWide, plainNarrow] = await Promise.all([
    compose(tiles, 16), compose(tiles, 4),
    composePlain(tiles, 16), composePlain(tiles, 4),
  ]);
  return { wide, narrow, plainWide, plainNarrow, total: tiles.length, missing: [...missing] };
}

async function getMosaic() {
  if (cached && cached.expires > Date.now()) return cached.mosaic;
  if (!building) {
    building = buildMosaic().then(mosaic => {
      cached = { mosaic, expires: Date.now() + lifetime };
      return mosaic;
    }).finally(() => { building = undefined; });
  }
  return building;
}

async function fillCache(names: string[]) {
  for (let offset = 0; offset < names.length; offset += 4) {
    await Promise.all(names.slice(offset, offset + 4).map(async name => {
      const size = 64;
      const avatar = await fetchLittleSkinFace(name, size) ?? await fetchMinotarFace(name, size);
      if (avatar) writeCache(cacheFilePath(name, size), avatar);
    }));
  }
}

export async function GET(request: Request) {
  const mosaic = await getMosaic();
  if (mosaic.missing.length && !filling && Date.now() >= nextFill) {
    filling = true;
    nextFill = Date.now() + 60 * 60_000;
    after(async () => {
      try {
        await fillCache(mosaic.missing);
        cached = undefined;
      } finally {
        filling = false;
      }
    });
  }
  const params = new URL(request.url).searchParams;
  const narrow = params.get("view") === "narrow";
  const plain = params.get("style") === "plain";
  const image = plain
    ? (narrow ? mosaic.plainNarrow : mosaic.plainWide)
    : (narrow ? mosaic.narrow : mosaic.wide);
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": plain ? "image/webp" : "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=300",
      "X-Member-Count": String(mosaic.total),
    },
  });
}
