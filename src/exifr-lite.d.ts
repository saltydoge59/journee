// exifr has no exports map, so its lite (JPEG + HEIC only) build has no types of its own.
declare module "exifr/dist/lite.esm.mjs" {
  export { default } from "exifr"
}
