// The app's modules the seed imports are typed with Vite's `import.meta.env`, which they only
// read in the browser. Typed here so they check without Vite's own types.
interface ImportMeta {
  readonly env: Record<string, string | undefined>;
}
