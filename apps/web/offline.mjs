import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const script = await build({
  stdin: {
    contents: `
import {createRoot} from 'react-dom/client'
import {App} from './app/App'
const root=createRoot(document.querySelector('#app'))
function show(){
 const route=location.hash.slice(1)||'/preview'
 root.render(<App key={route} path={route.split('?')[0]} go={url=>location.hash=url} replace={url=>location.replace('#'+url)}/>)
 scrollTo(0,0)
}
window.onhashchange=show; show()
`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  write: false,
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_STOK_MODE": '"offline"',
    "process.env.NEXT_PUBLIC_REPO_URL": "undefined",
    "process.env.NEXT_PUBLIC_VIDEO_URL": "undefined",
  },
});
let css = "";
for (const [family, id, style] of [
  ["Public Sans", "public-sans", "normal"],
  ["Source Serif 4", "source-serif-4", "normal"],
  ["Source Serif 4", "source-serif-4", "italic"],
]) {
  const data = readFileSync(
    "node_modules/@fontsource-variable/" +
      id +
      "/files/" +
      id +
      "-latin-wght-" +
      style +
      ".woff2",
    "base64",
  );
  css +=
    '@font-face{font-family:"' +
    family +
    ' Variable";font-weight:100 900;font-style:' +
    style +
    ";src:url(data:font/woff2;base64," +
    data +
    ")}";
}
writeFileSync(
  "../../Buka.html",
  '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StokPilot | TigaPilot</title><style>' +
    css +
    readFileSync("app/style.css", "utf8") +
    '</style><div id="app"></div><script>' +
    script.outputFiles[0].text +
    "</script></html>",
);
