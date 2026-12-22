// Vite's asset addresses, which web's modules import and the root project has no types for.
declare module '*.css?url' {
  const href: string;
  export default href;
}
