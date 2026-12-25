import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSettingsStore } from '../store/settings';
import { rehydrateAllStores } from './stores';
import { uid } from '../utils/format';

export { rehydrateAllStores, resetAllStores } from './stores';

export const BACKUP_PREFIX = 'daftari/';
const BACKUP_APP = 'daftari';
const BACKUP_VERSION = 2;

export type BackupFile = {
  app: typeof BACKUP_APP;
  version: number;
  createdAt: number;
  data: Record<string, string>;
  images?: Record<string, { extension: string; base64: string }>;
};

type InventoryImages = {
  state?: { products?: { images?: string[] }[]; categories?: { imageUri?: string }[] };
};

const isLocalImage = (uri: string) => uri.startsWith('file://');

function mapInventoryImages(value: InventoryImages, map: (uri: string) => string): InventoryImages {
  if (!value.state) return value;
  return {
    ...value,
    state: {
      ...value.state,
      products: value.state.products?.map((p) => ({ ...p, images: p.images?.map(map) })),
      categories: value.state.categories?.map((c) => ({ ...c, imageUri: c.imageUri ? map(c.imageUri) : undefined })),
    },
  };
}

/** Thrown with an Arabic message that can be shown to the user as is. */
export class BackupError extends Error {}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function backupFileName(ms: number): string {
  const d = new Date(ms);
  return `daftari-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(
    d.getHours()
  )}${pad(d.getMinutes())}.json`;
}

/** Collects every `daftari/` key from AsyncStorage. */
export async function collectBackup(): Promise<BackupFile> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(BACKUP_PREFIX));
  const pairs = await AsyncStorage.multiGet(keys);
  const data: Record<string, string> = {};
  for (const [key, value] of pairs) {
    if (value != null) data[key] = value;
  }
  const images: NonNullable<BackupFile['images']> = {};
  if (data['daftari/inventory']) {
    const inventory = JSON.parse(data['daftari/inventory']) as InventoryImages;
    const uris = new Set<string>();
    mapInventoryImages(inventory, (uri) => { if (isLocalImage(uri)) uris.add(uri); return uri; });
    for (const uri of uris) {
      try {
        const file = new File(uri);
        const extension = uri.match(/\.(jpg|jpeg|png|webp)$/i)?.[1].toLowerCase() ?? 'jpg';
        images[uri] = { extension, base64: await file.base64() };
      } catch {
        throw new BackupError('تعذّر نسخ إحدى صور المنتجات. تحقق من الصور ثم أعد المحاولة.');
      }
    }
  }
  return { app: BACKUP_APP, version: BACKUP_VERSION, createdAt: Date.now(), data, images };
}

/** Validates parsed JSON; throws BackupError when it is not one of our backups. */
export function parseBackup(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('الملف المختار ليس ملف نسخة احتياطية صالحاً');
  }
  const obj = raw as Partial<BackupFile> | null;
  if (!obj || typeof obj !== 'object' || obj.app !== BACKUP_APP || !obj.data || typeof obj.data !== 'object') {
    throw new BackupError('الملف المختار ليس نسخة احتياطية من دفتري');
  }
  const entries = Object.entries(obj.data);
  if (entries.length === 0) throw new BackupError('النسخة الاحتياطية فارغة');
  for (const [key, value] of entries) {
    if (!key.startsWith(BACKUP_PREFIX) || typeof value !== 'string') {
      throw new BackupError('محتوى النسخة الاحتياطية غير صالح');
    }
    try {
      JSON.parse(value);
    } catch {
      throw new BackupError('محتوى النسخة الاحتياطية تالف');
    }
  }
  return {
    app: BACKUP_APP,
    version: typeof obj.version === 'number' ? obj.version : BACKUP_VERSION,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    data: obj.data as Record<string, string>,
    images: obj.images,
  };
}

/**
 * Writes one JSON file with all app data and opens the share sheet so the
 * user can save it wherever they want. Stores `lastBackupAt`.
 */
export async function createBackup(): Promise<void> {
  const backup = await collectBackup();
  const file = new File(Paths.cache, backupFileName(backup.createdAt));
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(backup));

  if (!(await Sharing.isAvailableAsync())) {
    throw new BackupError('المشاركة غير متاحة على هذا الجهاز');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'حفظ النسخة الاحتياطية',
  });
  useSettingsStore.getState().update({ lastBackupAt: backup.createdAt });
}

/** Lets the user pick a backup file and validates it. Returns null when canceled. */
export async function pickBackup(): Promise<BackupFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/*', 'application/octet-stream'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  let text: string;
  try {
    text = await new File(result.assets[0].uri).text();
  } catch {
    throw new BackupError('تعذّرت قراءة الملف المختار');
  }
  return parseBackup(text);
}

/** Writes the backup keys back and reloads every store. */
export async function applyBackup(backup: BackupFile): Promise<void> {
  const data = { ...backup.data };
  if (backup.images && data['daftari/inventory']) {
    const replacements = new Map<string, string>();
    const created: File[] = [];
    const dir = new Directory(Paths.document, 'product-images');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    try {
      for (const [uri, image] of Object.entries(backup.images)) {
        if (!image || !/^(jpg|jpeg|png|webp)$/i.test(image.extension) || typeof image.base64 !== 'string' || !image.base64) {
          throw new Error('invalid image');
        }
        const file = new File(dir, `${uid()}.${image.extension.toLowerCase()}`);
        file.create();
        created.push(file);
        await file.write(image.base64, { encoding: 'base64' });
        replacements.set(uri, file.uri);
      }
      const inventory = JSON.parse(data['daftari/inventory']) as InventoryImages;
      data['daftari/inventory'] = JSON.stringify(mapInventoryImages(inventory, (uri) => replacements.get(uri) ?? uri));
    } catch {
      for (const file of created) { try { if (file.exists) file.delete(); } catch { /* cleanup */ } }
      throw new BackupError('تعذّرت استعادة صور المنتجات. لم تُستبدل البيانات.');
    }
  }
  await AsyncStorage.multiSet(Object.entries(data));
  await rehydrateAllStores();
}
