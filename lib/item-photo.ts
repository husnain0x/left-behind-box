export const maxPhotoBytes = 4 * 1024 * 1024;

export function isItemPhotoType(value: string): value is "image/jpeg" | "image/png" {
  return value === "image/jpeg" || value === "image/png";
}
