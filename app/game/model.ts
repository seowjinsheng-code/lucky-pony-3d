export type Person = {
  id: string;
  name: string;
  photo: string | null;
  source?: string;
  cutout?: boolean;
};
export type Result = { name: string; id: string; lane: number; time: number };
export type History = {
  distance?: number;
  date: string;
  seed: number;
  results: Result[];
  /** How many of the top finishers won a prize in this round. */
  winners?: number;
  demo: boolean;
};
export const COLORS = [
  "#ee775b",
  "#56b5cb",
  "#d8b04c",
  "#8da97c",
  "#b299d2",
  "#e48dad",
  "#e0995e",
  "#5f9ee0",
  "#9ec25a",
  "#c97fd4",
  "#4fb894",
  "#e07a9e",
];
export const DEMO_NAMES = [
  "Alex",
  "Mia",
  "Leo",
  "Sam",
  "Olivia",
  "Noah",
  "Emma",
  "Liam",
  "Ava",
  "Ethan",
  "Sofia",
  "Lucas",
  "Chloe",
  "Mason",
  "Ella",
  "James",
  "Grace",
  "Henry",
  "Lily",
  "Jack",
  "Emily",
  "Oscar",
  "Zoe",
  "Daniel",
  "Aria",
  "Max",
  "Isla",
  "Owen",
  "Ruby",
  "Ryan",
  "Ivy",
  "Oliver",
  "Amelia",
  "Charlie",
];
export const demoRoster = (): Person[] =>
  DEMO_NAMES.map((name, i) => ({ id: `demo-${i}`, name, photo: null }));
// A fresh install starts with a few sample riders so the game can be tried
// at once; hosts replace them with their own list in Settings.
export const defaultRoster = (): Person[] => demoRoster().slice(0, 8);
/** What an event host can brand: shown on the title, signboards and monument. */
export type Brand = { name: string; logo: string | null; color: string };
export const DEFAULT_BRAND: Brand = {
  name: "Lucky Pony Grand Prix",
  logo: null,
  color: "#4c2979",
};
export function validateBrand(value: unknown): Brand {
  const v = (value ?? {}) as Partial<Brand>;
  return {
    name:
      typeof v.name === "string" && v.name.trim()
        ? v.name.trim().slice(0, 40)
        : DEFAULT_BRAND.name,
    logo: isPhoto(v.logo) ? v.logo : null,
    color:
      typeof v.color === "string" && /^#[0-9a-fA-F]{6}$/.test(v.color)
        ? v.color
        : DEFAULT_BRAND.color,
  };
}
export const isPhoto = (s: unknown): s is string =>
  typeof s === "string" &&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) &&
  s.length < 3000000;
export function validateRoster(value: unknown): Person[] {
  if (!Array.isArray(value) || value.length > 500)
    throw new Error("Invalid roster file (500 riders at most)");
  const ids = new Set<string>();
  return value.map((p, i) => {
    if (!p || typeof p.name !== "string")
      throw new Error(`Rider ${i + 1} has no name`);
    const id =
      typeof p.id === "string" && p.id.length < 100 && !ids.has(p.id)
        ? p.id
        : crypto.randomUUID();
    ids.add(id);
    return {
      id,
      name: p.name.trim().slice(0, 30),
      photo: isPhoto(p.photo) ? p.photo : null,
      source: isPhoto(p.source) ? p.source : undefined,
      cutout: p.cutout === true,
    };
  });
}
export function dbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("lucky-pony-studio", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("settings");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function readData(key: string) {
  const db = await dbOpen();
  return new Promise<unknown>((resolve, reject) => {
    const req = db.transaction("settings").objectStore("settings").get(key);
    req.onsuccess = () => {
      resolve(req.result);
      db.close();
    };
    req.onerror = () => {
      reject(req.error);
      db.close();
    };
  });
}
export async function writeData(key: string, data: unknown) {
  const db = await dbOpen();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("settings", "readwrite");
    tx.objectStore("settings").put(data, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
export function download(
  name: string,
  data: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function readPhoto(file: File): Promise<string> {
  if (
    !/^image\/(jpeg|png|webp)$/.test(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw new Error("Choose a JPG, PNG or WebP image under 20MB");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL(
    file.type === "image/png" ? "image/png" : "image/jpeg",
    0.9,
  );
}
