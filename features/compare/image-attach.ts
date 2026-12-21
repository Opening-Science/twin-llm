import {
  type ChatImage,
  IMAGE_JPEG_QUALITY,
  IMAGE_TOO_LARGE_SENTENCE,
  isChatImageType,
  MAX_CHAT_IMAGE_BASE64,
  MAX_CHAT_IMAGES,
  MAX_IMAGE_EDGE,
  MAX_PICKED_IMAGE_BYTES,
  TOO_MANY_IMAGES_SENTENCE,
} from "@/infrastructure/chat-images";

/**
 * Images attached in the prompt bar (`infrastructure/chat-images.ts`): which
 * picked or pasted files are taken, and each one scaled down in the browser
 * to at most 1568 pixels on its long side and re-encoded as JPEG, so a
 * request stays small. A file is refused before it is read when it is not a
 * PNG, JPEG or WebP, or is over 20 MB. The images stay in this tab's memory.
 */

export const IMAGE_KIND_NOTICE = "Only PNG, JPEG and WebP images can be attached.";
export const IMAGE_FILE_TOO_LARGE_NOTICE =
  "That image is over 20 MB. Pick a smaller one.";
export const IMAGE_UNREADABLE_NOTICE = "That image couldn't be read. Try another one.";
export const IMAGE_LIMIT_NOTICE = TOO_MANY_IMAGES_SENTENCE;

/** One attached image as the prompt bar holds it, with a key for its list. */
export type AttachedImage = ChatImage & Readonly<{ id: string }>;

type PickedFile = Readonly<{ type: string; size: number }>;

/**
 * The files to read, in order, and the notice for any left out: one of a
 * kind the chat does not take, one over 20 MB, or one past the fourth image.
 */
export const takeImageFiles = <F extends PickedFile>(
  files: readonly F[],
  alreadyAttached: number,
): Readonly<{ take: readonly F[]; notice: string | null }> => {
  const room = Math.max(0, MAX_CHAT_IMAGES - alreadyAttached);
  const kinds = files.filter((file) => isChatImageType(file.type));
  const sized = kinds.filter((file) => file.size <= MAX_PICKED_IMAGE_BYTES);
  const take = sized.slice(0, room);
  const notice =
    kinds.length < files.length
      ? IMAGE_KIND_NOTICE
      : sized.length < kinds.length
        ? IMAGE_FILE_TOO_LARGE_NOTICE
        : take.length < sized.length
          ? IMAGE_LIMIT_NOTICE
          : null;
  return { take, notice };
};

/** The size an image is drawn at: its own, or scaled so the long side is `maxEdge`. */
export const scaledSize = (
  width: number,
  height: number,
  maxEdge: number = MAX_IMAGE_EDGE,
): Readonly<{ width: number; height: number }> => {
  const long = Math.max(width, height);
  if (long <= maxEdge) return { width, height };
  const scale = maxEdge / long;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/** An image held in memory as the `data:` URL a thumbnail or the viewer shows. */
export const imageSource = (image: ChatImage): string =>
  `data:${image.mediaType};base64,${image.data}`;

/** The base64 part of a `data:` URL. */
export const base64OfDataUrl = (url: string): string => url.slice(url.indexOf(",") + 1);

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("not read"));
    };
    reader.onerror = () => reject(new Error("not read"));
    reader.readAsDataURL(blob);
  });

export type PreparedImage =
  Readonly<{ ok: true; image: ChatImage }> | Readonly<{ ok: false; notice: string }>;

/**
 * One file scaled down and re-encoded as JPEG on a white ground (a PNG's
 * transparent parts would otherwise turn black). Browser only.
 */
export const prepareImage = async (file: Blob): Promise<PreparedImage> => {
  try {
    const bitmap = await createImageBitmap(file);
    const size = scaledSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (context === null) {
      bitmap.close();
      return { ok: false, notice: IMAGE_UNREADABLE_NOTICE };
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", IMAGE_JPEG_QUALITY),
    );
    if (blob === null) return { ok: false, notice: IMAGE_UNREADABLE_NOTICE };
    const data = base64OfDataUrl(await readAsDataUrl(blob));
    if (data.length > MAX_CHAT_IMAGE_BASE64) {
      return { ok: false, notice: IMAGE_TOO_LARGE_SENTENCE };
    }
    return { ok: true, image: { mediaType: "image/jpeg", data } };
  } catch {
    return { ok: false, notice: IMAGE_UNREADABLE_NOTICE };
  }
};
