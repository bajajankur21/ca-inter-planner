// Clickjacking guard. GitHub Pages cannot send a frame-ancestors header (and a <meta> CSP ignores that directive),
// so the planner refuses to start inside another site's frame and offers to open in its own tab instead.
// Imported first by app.js: throwing here stops every other module from running.
if (window.top !== window.self) {
  document.body.innerHTML = '<p class="framed">CA INTER HQ only opens in its own tab. <a href="./" target="_top">Open it</a></p>';
  throw new Error('CA INTER HQ does not run inside a frame');
}
