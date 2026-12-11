import {createHash} from 'node:crypto';
import {readdir,readFile,writeFile} from 'node:fs/promises';
const output=new URL('../dist/',import.meta.url);
const rootFiles=(await readdir(output)).filter(name=>name!=='sw.js'&&name!=='assets'&&name!=='icons'&&!name.startsWith('.'));
const assets=(await readdir(new URL('assets/',output))).map(name=>'assets/'+name);
const icons=(await readdir(new URL('icons/',output))).map(name=>'icons/'+name);
const files=[...rootFiles,...assets,...icons].sort();
if(process.env.SPORE_API_URL) {
  await writeFile(new URL('api-config.json',output),JSON.stringify({url:process.env.SPORE_API_URL})+'\n');
}
const hash=createHash('sha256');
for(const file of files)hash.update(await readFile(new URL(file,output)));
const worker=`
const CACHE='spore-${hash.digest('hex').slice(0,17)}';
const files=${JSON.stringify(files)};
const urls=files.map(file=>new URL(file,self.registration.scope).href);
const index=new URL('index.html',self.registration.scope).href;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload',credentials:'same-origin'}))))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('spore-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope))return;
  if(request.mode==='navigate'){
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(index)).then(cached=>cached||fetch(request)));
  } else if(urls.includes(request.url)) {
    event.respondWith(caches.open(CACHE).then(cache=>cache.match(request,{ignoreVary:true})).then(cached=>cached||fetch(request)));
  }
});
`;
await writeFile(new URL('sw.js',output),worker);
await writeFile(new URL('.nojekyll',output),'');
