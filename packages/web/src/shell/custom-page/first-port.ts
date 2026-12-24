declare global {
  interface Window {
    /** The first port the sealed page sent before the site was ready for it; null while there is none, undefined once taken. */
    firstPort?: MessagePort | null;
  }
}

/**
 * For the head of a page drawn on the server with a sealed page in it (routes/$slug.tsx): keeps the port the frame's
 * document sends before anything else until the site takes it (sealed-page.tsx, which has the same rule for whose it is).
 * Asked for later, the page's own code could answer first. A client-side navigation needs none of it.
 */
export const keepFirstPort =
  'if(document.readyState==="loading"){window.firstPort=null;addEventListener("message",({source,origin,ports:[port]})=>{if(port&&firstPort===null&&origin==="null"&&(!source||source===document.querySelector(".cp-sealed")?.contentWindow))firstPort=source?port:new MessageChannel().port1})}';
