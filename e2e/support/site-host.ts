/** The site's own address as its messages name it (ShellData.siteHost): the host of the server's PUBLIC_ORIGIN, which scripts/lane.sh and CI set. */
export function siteHost(): string {
  const origin = process.env.PUBLIC_ORIGIN;
  if (!origin) throw new Error('PUBLIC_ORIGIN is unset: run lane_env=$(sh scripts/lane.sh <lane>) && eval "$lane_env" first');
  return new URL(origin).host;
}
