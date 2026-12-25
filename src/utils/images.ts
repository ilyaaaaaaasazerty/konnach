import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { uid } from './format';

const isRemote = (uri: string) => /^https?:\/\//i.test(uri);

function imagesDir(): Directory {
  const dir = new Directory(Paths.document, 'product-images');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/**
 * Opens the camera or the gallery (asks for permission), copies the picked picture
 * into the document directory and returns its file:// URI, or null when cancelled.
 */
export async function pickImage(source: 'camera' | 'library'): Promise<string | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error(
      source === 'camera' ? 'يلزم السماح باستخدام الكاميرا لالتقاط صورة' : 'يلزم السماح بالوصول إلى الصور',
    );
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.6,
    allowsEditing: false,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const ext = (asset.uri.split('?')[0].match(/\.(jpe?g|png|webp)$/i)?.[1] ?? 'jpg').toLowerCase();
  const dest = new File(imagesDir(), `${Date.now()}-${uid()}.${ext}`);
  await new File(asset.uri).copy(dest);
  return dest.uri;
}

export async function deleteLocalImage(uri: string): Promise<void> {
  if (!uri || isRemote(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // already gone or not ours: nothing to do
  }
}
