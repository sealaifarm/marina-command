import { isCloud, sb } from "./supabase";

/*
 * Files: member documents and issue photos.
 * Cloud: the private "marina-files" bucket in Supabase Storage, under <marina id>/members/<member id>/ or <marina id>/staff/.
 * Demo: this browser's IndexedDB, so the sample works offline. Paths start with "idb:".
 * Sample records point at "sample:<kind>" and are drawn on the fly.
 */

const BUCKET = "marina-files";
export const MAX_FILE_MB = 15;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif", "application/pdf"];
export const FILE_ACCEPT = "image/*,application/pdf";

export interface StoredFile { path: string; fileName: string; size: number; mime: string }

/* ---------- demo storage (IndexedDB) ---------- */
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("marina-command-files", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction("files", mode).objectStore("files"));
    r.onsuccess = () => resolve(r.result as T);
    r.onerror = () => reject(r.error);
  });
}

/** Big phone photos are shrunk before upload: quicker on a dock with one bar of signal. */
export async function shrinkImage(file: File, maxSide = 2000): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 600_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 2_500_000) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

export function checkFile(file: File): string | null {
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `That file is too big. Please choose one under ${MAX_FILE_MB} MB.`;
  if (file.type && !ACCEPT.includes(file.type)) return "Please choose a photo or a PDF.";
  return null;
}

const safeName = (n: string) => n.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").slice(-80) || "file";

/** Upload into a marina's folder ("members/<id>" or "staff"). Demo mode keeps it in this browser. */
export async function uploadFile(marinaId: string | null, folder: string, file: File): Promise<StoredFile> {
  const err = checkFile(file);
  if (err) throw new Error(err);
  const body = file.type.startsWith("image/") ? await shrinkImage(file) : file;
  const mime = body.type || file.type || "application/octet-stream";
  const fileName = file.name || "photo.jpg";
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  if (!isCloud || !marinaId) {
    await idbDo("readwrite", (s) => s.put(body, id));
    return { path: `idb:${id}`, fileName, size: body.size, mime };
  }
  const path = `${marinaId}/${folder}/${id}-${safeName(fileName)}`;
  const { error } = await sb().storage.from(BUCKET).upload(path, body, { contentType: mime, upsert: false });
  if (error) throw new Error(/row-level|policy|denied/i.test(error.message) ? "You don't have access to upload here." : `The upload didn't work: ${error.message}`);
  return { path, fileName, size: body.size, mime };
}

export async function removeFile(path: string | null | undefined) {
  if (!path || path.startsWith("sample:")) return;
  try {
    if (path.startsWith("idb:")) await idbDo("readwrite", (s) => s.delete(path.slice(4)));
    else if (isCloud) await sb().storage.from(BUCKET).remove([path]);
  } catch {
    /* the record is gone either way; an orphaned file is harmless */
  }
}

const urlCache = new Map<string, { url: string; until: number }>();

/** A short-lived link to view or download a file. */
export async function fileUrl(path: string, sample?: SampleInfo): Promise<string> {
  if (path.startsWith("sample:")) return sampleDocument(path.slice(7), sample ?? {});
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  let url: string;
  if (path.startsWith("idb:")) {
    const blob = await idbDo<Blob | undefined>("readonly", (s) => s.get(path.slice(4)));
    if (!blob) throw new Error("This file is no longer in this browser.");
    url = URL.createObjectURL(blob);
  } else {
    const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(path, 3600);
    if (error || !data) throw new Error("This file couldn't be opened.");
    url = data.signedUrl;
  }
  urlCache.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
  return url;
}

export const isImage = (mime: string, path = "") => path.startsWith("sample:") || mime.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(path);
export const isPdf = (mime: string, path = "") => !path.startsWith("sample:") && (mime === "application/pdf" || /\.pdf$/i.test(path));

export function fmtSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/* ---------- sample certificates, drawn as SVG ---------- */
export interface SampleInfo { name?: string; boat?: string; carrier?: string; policy?: string; liability?: number | null; expires?: string | null; marina?: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function sampleDocument(kind: string, i: SampleInfo): string {
  const reg = kind === "registration";
  const rows: [string, string][] = reg
    ? [["Owner", i.name ?? ""], ["Vessel", i.boat ?? ""], ["Valid through", i.expires ?? ""]]
    : [["Named insured", i.name ?? ""], ["Vessel", i.boat ?? ""], ["Carrier", i.carrier ?? ""], ["Policy number", i.policy ?? ""],
      ["Liability", i.liability ? `$${i.liability.toLocaleString("en-US")}` : ""], ["Expires", i.expires ?? ""], ["Additional insured", i.marina ?? ""]];
  const body = rows.map(([k, v], n) => `<text x="64" y="${238 + n * 52}" font-size="15" fill="#767674">${esc(k)}</text><text x="270" y="${238 + n * 52}" font-size="17" font-weight="600" fill="#1B1B1B">${esc(v)}</text><line x1="64" x2="736" y1="${256 + n * 52}" y2="${256 + n * 52}" stroke="#EAEBE7"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000" font-family="Montserrat, Helvetica, Arial, sans-serif">
<rect width="800" height="1000" fill="#fff"/><rect x="24" y="24" width="752" height="952" rx="18" fill="none" stroke="#EAEBE7" stroke-width="2"/>
<text x="64" y="110" font-size="30" font-weight="800" fill="#1B1B1B">${reg ? "Certificate of Number" : "Certificate of Insurance"}</text>
<text x="64" y="146" font-size="15" fill="#767674">${reg ? "State boat registration" : "Marine yacht policy · Protection and indemnity"}</text>
<rect x="64" y="176" width="672" height="4" rx="2" fill="#BFE6DB"/>${body}
<text x="64" y="930" font-size="13" fill="#A3A39F">Sample document for the demo marina</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
