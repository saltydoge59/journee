import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Shrink phone photos before they leave the device. createImageBitmap applies
// EXIF orientation by default; EXIF metadata is dropped.
// Anything undecodable (e.g. HEIC in Chrome) or not actually smaller goes up untouched.
export async function resizeImage(file: File, maxEdge = 2048): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 })
    if (blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" })
  } catch {
    return file
  }
}

// When the photo was taken, as the camera's local wall-clock time ("2026-12-17T14:03:22").
// Read from the original file, since resizeImage drops EXIF. null when the file has no
// date (screenshots, edited or downloaded images) or can't be parsed.
export async function photoTakenAt(file: File): Promise<string | null> {
  try {
    const { default: exifr } = await import("exifr/dist/lite.esm.mjs")
    // A top-level `pick` throws in the lite build; scope it to the EXIF block. reviveValues off
    // keeps the raw string, since a revived Date is read in the browser's time zone, not the camera's.
    const tags = await exifr.parse(file, { exif: { pick: ["DateTimeOriginal", "CreateDate"] }, reviveValues: false })
    const raw: unknown = tags?.DateTimeOriginal ?? tags?.CreateDate
    const m = typeof raw === "string" && raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/)
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null
  } catch {
    return null
  }
}
