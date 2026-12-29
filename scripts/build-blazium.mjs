import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {resolve,relative} from "node:path";
import {build} from "vite";
import {exportCoinPacks} from "./blazium-catalog.mjs";

const dir=resolve(".local/releases/Blazium/web");
Object.assign(process.env,{
  VITE_BASE:"./", VITE_STORE:"blazium", VITE_NETWORK_MODE:"auto",
  VITE_SERVER_URL:"wss://sumo.useffarahmand.com", VITE_PUBLIC_URL:""
});
await build({root:"apps/client",mode:"blazium",build:{outDir:dir,emptyOutDir:true},
  plugins:[{
    name:"blazium-web",
    transformIndexHtml(html){return html.replace(/<meta [^>]*content="https:[^>]*>/g,"").replace(/<link rel="(?:author|manifest)"[^>]*>/g,"")},
    // The browser pack accepts JS assets, but no standalone Rive file.
    // Keep the original animation bytes in the bundle for offline startup.
    config() {
      return { define: { __BLAZIUM_RIVE__: JSON.stringify(readFileSync("apps/client/public/rive/sumo-rive.riv").toString("base64")) } };
    },
    enforce:"post",
    renderChunk(code){
      // This edition has no MathML elements or service worker preloads. Omit
      // React's unused cases, which the web player rejects during validation.
      return code.replaceAll('case "serviceworker":', "")
        .replaceAll('case"serviceworker":', "")
        .replace(/case\s*(?:2|"math"):\s*(\w+)\s*=\s*(\w+)\.createElementNS\(\s*"http:\/\/www\.w3\.org\/1998\/Math\/MathML",\s*(\w+)\s*\);\s*break;/g, "")
        .replace(/case\s*"http:\/\/www\.w3\.org\/1998\/Math\/MathML":\s*return 2;/g, "")
        // Express Three's two literal slashes as a repetition. The original
        // regex delimiter and flags look like a protocol-relative i.test host.
        .replaceAll('/^https?:\\/\\//i', '/^https?:[/]{2}/i')
        .replaceAll('/^(https?:)?\\/\\//i', '/^(https?:)?[/]{2}/i')
        .replaceAll("https://react.dev/errors/","React error #")
        .replace(/See: https:\/\/(docs\.pmnd\.rs|github\.com\/react-spring)\/[\w./#-]+/g,"")
        .replaceAll("ws://127.0.0.1:2567","wss://sumo.useffarahmand.com")
        .replace(/https:\/\/www\.useffarahmand\.com(\/en\/projects\/mini-sumo)?/g,"");
    }
  }]});
for(const f of readdirSync(dir,{recursive:true}).filter(f=>/\.(js|html|css|json|svg|webmanifest)$/i.test(f))){
  const data=readFileSync(resolve(dir,f));
  if(data.length>4194304)throw Error(f+" exceeds 4 MiB");
  for(const [url] of data.toString().matchAll(/(?:https?|wss?):\/\/[\w.:-]+/gi)){
    if(!["https://sumo.useffarahmand.com","wss://sumo.useffarahmand.com","http://www.w3.org"].includes(url))throw Error(f+" "+url);
  }
}
execFileSync("tar",["-a","-cf",resolve(dir,"../Mini-Sumo-3D.zip"),"-C",dir,...readdirSync(dir)]);
const manifest = ["version: v1","spec: addfiles","asset:","    type: game",
  "    version: "+JSON.parse(readFileSync("package.json","utf8")).version,
  "    channel: stable","    os: web","    arch: wasm32","    files:"];
for (const f of readdirSync(dir,{recursive:true,withFileTypes:true})) {
  if(f.isFile())manifest.push("        - file: "+JSON.stringify(relative(dir,resolve(f.parentPath,f.name)).replaceAll("\\","/")));
}
writeFileSync(resolve(dir,"../web-files.yml"),manifest.join("\n")+"\n");
exportCoinPacks(dir);

