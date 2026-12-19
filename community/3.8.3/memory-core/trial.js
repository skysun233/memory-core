(() => {
  const get=id=>document.getElementById('trial'+id);
  const file=get('-file'),rows=get('-rows'),state=get('-state');
  get('-open').onclick=()=>get('').showModal();
  get('-close').onclick=()=>get('').close();
  get('-load').onclick=()=>file.click();
  file.onchange=async()=>{
    const source=file.files[0];
    if(!source)return;
    file.value='';
    rows.replaceChildren();
    try{
      if(source.size>65536)throw Error();
      const snap=JSON.parse(await source.text());
      if(snap.version!==1||!Array.isArray(snap.rows)||!Number.isFinite(snap.updated))throw Error();
      state.textContent=new Date(snap.updated).toLocaleString()+' · 向量'+(snap.ready?'就绪':'未就绪')+
        ' · 排队 '+Number(snap.pending)+' · 超时 '+Number(snap.timeout);
      for(const r of snap.rows.slice(-80).reverse()){
        const li=document.createElement('li');
        li.textContent=[r.stage,r.scope,r.state,r.evidence!=null?'证据 '+r.evidence+' 条 · 向量调用 '+r.vectors+' 次 · 推理 '+r.inferred+' 次 · '+r.ms+' ms':'',r.chars?r.chars+' 字':'',r.ref?'# '+r.ref:''].filter(Boolean).join('  ·  ');
        rows.append(li);
      }
    }catch{state.textContent='无法读取，请选择有效的诊断快照。';}
  };
})();
