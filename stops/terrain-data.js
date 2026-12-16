// Start the download while the parser fetches Three.js.
async function loadTerrain(id) {
  try {
    if (!window.DecompressionStream || !window.terrainFiles) throw Error('Legacy terrain');
    const response = await fetch('../' + terrainFiles[id]);
    if (!response.ok) throw Error(response.status);
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const split = bytes.indexOf(10);
    const data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, split)));
    const g = data.geo, size = ((g.n ?? g.nx)+1)*((g.n ?? g.nz)+1);
    const planes = bytes.subarray(split+1);
    if (planes.length !== size*2) throw Error('Invalid height grid');
    const heights = g.heights = new Uint16Array(size);
    for (let i=0,h=0;i<size;i++) {
      h = (h + planes[i] + (planes[i+size]<<8)) & 65535;
      heights[i] = h;
    }
    return data;
  } catch {
    // Keep file:// previews and browsers without gzip streams working.
    function script(name) {
      return new Promise((resolve,reject) => {
        const el = document.createElement('script');
        el.src = '../data/'+name+'.js';
        el.onload = resolve;
        el.onerror = reject;
        document.head.append(el);
      });
    }
    await script(id+'-geo');
    if (id==='summit') await script('summit-detail');
    const geo = id==='range' ? window.GEO3 : SUMMIT_GEO;
    const raw = atob(geo.dem);
    geo.heights = Uint16Array.from({length:raw.length/2},(_,i)=>raw.charCodeAt(i*2) | raw.charCodeAt(i*2+1)<<8);
    return {geo,detail:id==='summit'?SUMMIT_DETAIL:null};
  }
}
