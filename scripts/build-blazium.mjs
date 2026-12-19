import {execFileSync} from "node:child_process";
import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {resolve,relative} from "node:path";
import {build} from "vite";

const dir=resolve(".local/releases/Blazium/web");
Object.assign(process.env,{
  VITE_BASE:"./", VITE_STORE:"blazium", VITE_NETWORK_MODE:"auto",
  VITE_SERVER_URL:"wss://sumo.useffarahmand.com", VITE_PUBLIC_URL:""
});
await build({root:"apps/client",mode:"blazium",build:{outDir:dir,emptyOutDir:true},
  plugins:[{
    name:"blazium-web",
    transformIndexHtml(html){return html.replace(/<meta [^>]*content="https:[^>]*>/g,"").replace(/<link rel="author"[^>]*>/g,"")},
    enforce:"post",
    renderChunk(code){
      return code.replaceAll("https://react.dev/errors/","React error #")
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

