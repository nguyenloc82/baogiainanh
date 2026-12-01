import type { PhotoItem } from '../types';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|bmp|gif|avif|jfif)$/i;

const PRESET_FOLDER_RULES: { pattern: RegExp; presetId: string }[] = [
  { pattern: /(?:^|[\\/_ -])2\s*[x×]\s*3(?:$|[\\/_ -])/i, presetId: '2x3' },
  { pattern: /(?:^|[\\/_ -])3\s*[x×]\s*4(?:$|[\\/_ -])/i, presetId: '3x4' },
  { pattern: /(?:^|[\\/_ -])4\s*[x×]\s*6(?:$|[\\/_ -])/i, presetId: '4x6' },
  { pattern: /(?:^|[\\/_ -])6\s*[x×]\s*9(?:$|[\\/_ -])/i, presetId: '6x9' },
  { pattern: /(?:^|[\\/_ -])10\s*[x×]\s*15(?:$|[\\/_ -])/i, presetId: '10x15' },
  { pattern: /(?:^|[\\/_ -])(?:tem\s*)?2\s*[x×]\s*2(?:$|[\\/_ -])/i, presetId: 'tem-2x2' },
  { pattern: /(?:^|[\\/_ -])9\s*[x×]\s*12(?:$|[\\/_ -])/i, presetId: '9x12' },
  { pattern: /(?:^|[\\/_ -])(?:89\s*[x×]\s*127|9\s*[x×]\s*13)(?:$|[\\/_ -])/i, presetId: '89x127' },
  { pattern: /(?:^|[\\/_ -])13\s*[x×]\s*18(?:$|[\\/_ -])/i, presetId: '13x18' },
  { pattern: /(?:^|[\\/_ -])(?:152\s*[x×]\s*203|15\s*[x×]\s*20|6\s*[x×]\s*8)(?:$|[\\/_ -])/i, presetId: '152x203' },
  { pattern: /(?:^|[\\/_ -])(?:203\s*[x×]\s*254|20\s*[x×]\s*25|8\s*[x×]\s*10)(?:$|[\\/_ -])/i, presetId: '203x254' },
  { pattern: /(?:^|[\\/_ -])(?:105\s*[x×]\s*148|a6)(?:$|[\\/_ -])/i, presetId: 'a6' },
  { pattern: /(?:^|[\\/_ -])(?:148\s*[x×]\s*210|a5)(?:$|[\\/_ -])/i, presetId: 'a5' },
  { pattern: /(?:^|[\\/_ -])(?:210\s*[x×]\s*297|a4)(?:$|[\\/_ -])/i, presetId: 'a4' },
];

export function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true;
  }
  return IMAGE_EXT_REGEX.test(file.name);
}

/**
 * Nhận diện kích thước in gợi ý từ tên thư mục con (ví dụ: `4x6/anh1.jpg`, `6x9/img.png`).
 */
export function detectPresetFromPath(relativePath: string): string | undefined {
  for (const rule of PRESET_FOLDER_RULES) {
    if (rule.pattern.test(relativePath)) {
      return rule.presetId;
    }
  }
  return undefined;
}

interface RawFileEntry {
  file: File;
  relativePath: string;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: FileSystemEntryLike[]) => void,
      error?: (err: unknown) => void
    ) => void;
  };
}

async function readAllDirectoryEntries(
  entry: FileSystemEntryLike
): Promise<FileSystemEntryLike[]> {
  if (!entry.createReader) return [];
  const reader = entry.createReader();
  const allEntries: FileSystemEntryLike[] = [];

  // Browser chỉ trả về tối đa ~100 entry mỗi lần gọi readEntries()
  while (true) {
    const batch = await new Promise<FileSystemEntryLike[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    allEntries.push(...batch);
  }
  return allEntries;
}

async function traverseEntry(
  entry: FileSystemEntryLike,
  parentPath: string
): Promise<RawFileEntry[]> {
  const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;

  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    return [{ file, relativePath: currentPath }];
  }

  if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry);
    const nested = await Promise.all(
      children.map((child) => traverseEntry(child, currentPath))
    );
    return nested.flat();
  }

  return [];
}

/**
 * Trích xuất toàn bộ file ảnh từ thao tác kéo-thả (hỗ trợ kéo thả cả thư mục lồng nhau).
 */
export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<RawFileEntry[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) => {
      const getter = (
        item as DataTransferItem & {
          webkitGetAsEntry?: () => FileSystemEntryLike | null;
        }
      ).webkitGetAsEntry;
      return getter ? getter.call(item) : null;
    })
    .filter((entry): entry is FileSystemEntryLike => entry !== null);

  if (entries.length > 0) {
    const traversed = await Promise.all(entries.map((e) => traverseEntry(e, '')));
    return traversed
      .flat()
      .filter((item) => isSupportedImageFile(item.file));
  }

  return Array.from(dataTransfer.files ?? [])
    .filter(isSupportedImageFile)
    .map((file) => ({
      file,
      relativePath: file.webkitRelativePath || file.name,
    }));
}

export function extractFilesFromFileList(fileList: FileList): RawFileEntry[] {
  return Array.from(fileList)
    .filter(isSupportedImageFile)
    .map((file) => ({
      file,
      relativePath: file.webkitRelativePath || file.name,
    }));
}

export function loadImageDimensions(
  url: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    };
    img.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    img.src = url;
  });
}

function createPhotoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Nạp danh sách file/thư mục thành PhotoItem[] sẵn sàng dàn trang.
 */
export async function loadPhotoItems(
  entries: RawFileEntry[]
): Promise<PhotoItem[]> {
  const sorted = [...entries].sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, 'vi', { numeric: true })
  );

  const loaded = await Promise.all(
    sorted.map(async ({ file, relativePath }): Promise<PhotoItem | null> => {
      const url = URL.createObjectURL(file);
      try {
        const { width, height } = await loadImageDimensions(url);
        return {
          id: createPhotoId(),
          name: file.name,
          relativePath,
          detectedPresetId: detectPresetFromPath(relativePath),
          originalUrl: url,
          activeUrl: url,
          originalWidth: width,
          originalHeight: height,
          width,
          height,
          copies: 1,
          panX: 0,
          panY: 0,
          zoom: 1,
          rotationDeg: 0,
          isEnhanced: false,
        };
      } catch {
        URL.revokeObjectURL(url);
        return null;
      }
    })
  );

  return loaded.filter((item): item is PhotoItem => item !== null);
}
