/** A font file as a data URL, as Vite gives an import that ends in `?inline`. */
declare module '*.woff2?inline' {
  const url: string;
  export default url;
}
