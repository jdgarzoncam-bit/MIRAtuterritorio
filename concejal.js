/* MIRA — Módulo Concejal (extraído de app.js el 2026-12-20; se carga después de app.js y usa sus globales: map, poligonosPorNombre, escapeActivityHtml). */
// MÓDULO CONCEJAL V14 — separado de las actividades generales del partido.
(function initConcejalModule(){
  const workspace=document.getElementById('concejalWorkspace');
  if(!workspace)return;
  const form=document.getElementById('concejalActivityForm');
  const barrioInput=document.getElementById('concejalBarrioInput');
  const descriptionInput=document.getElementById('concejalActivityDescription');
  const dateInput=document.getElementById('concejalActivityDate');
  const options=document.getElementById('concejalBarriosOptions');
  const list=document.getElementById('concejalHistoryList');
  const notice=document.getElementById('concejalFormNotice');
  let records=[]; let commitments=[]; let editingId=null; let miniMap=null; let miniLayer=null; let miniTileLayer=null; let selectedFeatureLayer=null; let featureCollection=null; let selectedConcejalBarrio=''; let concejalBackendReady=false; let concejalLoading=false;
  function persist(){document.getElementById('concejalSidebarCount').textContent=records.length+' actividades registradas en Neon';renderHistory();renderDashboard()}
  function mapConcejalActivity(r){return {id:r.id,barrio:r.barrio,description:r.descripcion||'',date:String(r.fecha||'').slice(0,10),createdAt:r.created_at||'',updatedAt:r.updated_at||''}}
  function mapConcejalCommitment(c){return {id:c.id,barrio:c.barrio,text:c.compromiso||'',with:c.adquirido_con||'',date:String(c.fecha||'').slice(0,10),deadline:c.fecha_limite?String(c.fecha_limite).slice(0,10):'',status:c.estado||'Pendiente',result:c.resultado||'',achieved:!!c.logrado,createdAt:c.created_at||'',updatedAt:c.updated_at||''}}
  async function loadConcejalFromNeon(){
    if(concejalLoading)return;
    if(!window.MIRA_CURRENT_USER)throw new Error('Inicia sesión para consultar la gestión del concejal.');
    if(!window.MIRA_DATA)throw new Error('El cliente de Neon no está disponible.');
    concejalLoading=true;
    const storageNotice=document.getElementById('concejalStorageNotice');
    if(storageNotice)storageNotice.textContent='Consultando actividades y compromisos en Neon…';
    try{
      const [activityRows,commitmentRows]=await Promise.all([
        window.MIRA_DATA.listConcejalActivities({limit:500}),
        window.MIRA_DATA.listConcejalCommitments({limit:500})
      ]);
      records=(activityRows||[]).map(mapConcejalActivity);
      commitments=(commitmentRows||[]).map(mapConcejalCommitment);
      concejalBackendReady=true;
      if(storageNotice)storageNotice.textContent='Conectado a Neon. Las actividades y los compromisos se guardan de forma centralizada.';
      persist();renderCommitments();renderDashboard();
      return true;
    }catch(error){
      concejalBackendReady=false;
      if(storageNotice)storageNotice.textContent='No fue posible consultar Neon: '+(error.message||'Error de conexión');
      throw error;
    }finally{concejalLoading=false}
  }
  window.addEventListener('mira:authenticated',()=>loadConcejalFromNeon().catch(error=>console.error('[MIRA Concejal] Error cargando Neon:',error)));
  function esc(v){return escapeActivityHtml(v)}
  function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
  function getNames(){return Object.keys(poligonosPorNombre||{}).sort((a,b)=>a.localeCompare(b,'es'))}
  function populateNames(){const names=getNames(); options.innerHTML=names.map(n=>'<option value="'+esc(n)+'"></option>').join(''); if(!names.length) fetch('./barrios_poligonos_kml_aportado.geojson').then(r=>r.ok?r.json():Promise.reject()).then(fc=>{featureCollection=fc;const ns=(fc.features||[]).map(f=>(f.properties&&(f.properties.name||f.properties.Name||f.properties.nombre||f.properties.NOMBRE))||'').filter(Boolean);options.innerHTML=[...new Set(ns)].sort((a,b)=>a.localeCompare(b,'es')).map(n=>'<option value="'+esc(n)+'"></option>').join('');}).catch(()=>{});else if(!featureCollection)fetch('./barrios_poligonos_kml_aportado.geojson').then(r=>r.ok?r.json():Promise.reject()).then(fc=>{featureCollection=fc;}).catch(()=>{});}
  function initMiniMap(){
    if(miniMap||!window.L)return;
    const el=document.getElementById('concejalMiniMap');
    if(!el)return;
    miniMap=L.map(el,{zoomControl:false,scrollWheelZoom:false,attributionControl:true,preferCanvas:true}).setView([4.8123,-74.3542],13);
    // La mini cartografía utiliza exactamente la misma fuente satelital que el mapa principal.
    miniTileLayer=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
      minZoom:10,maxZoom:19,attribution:'Tiles © Esri',crossOrigin:true
    }).addTo(miniMap);
    miniLayer=L.geoJSON(null,{
      style:f=>{
        const p=f.properties||{},st=p.estilo_kml||{};
        return {
          color:st.line||p.stroke||p.color||'#36dce9',
          weight:Math.max(2,Number(st.lineWidth)||2),
          fillColor:st.fill||p.fill||p.color||'#20c7df',
          fillOpacity:Math.max(.18,Math.min(.38,Number(st.fillOpacity)||.26))
        };
      },
      onEachFeature:(f,l)=>{
        const p=f.properties||{},n=p.name||p.Name||p.nombre||p.NOMBRE||'Sector';
        l.bindTooltip(n,{sticky:true});
      }
    }).addTo(miniMap);
    const applyFeatureCollection=fc=>{
      if(!fc||!Array.isArray(fc.features))return;
      featureCollection=fc;
      if(miniLayer){miniLayer.clearLayers();miniLayer.addData(fc);}
      if(selectedConcejalBarrio)requestAnimationFrame(()=>focusBarrio(selectedConcejalBarrio));
    };
    if(featureCollection)applyFeatureCollection(featureCollection);
    else fetch('./barrios_poligonos_kml_aportado.geojson')
      .then(response=>{if(!response.ok)throw new Error('No fue posible cargar los polígonos territoriales.');return response.json();})
      .then(applyFeatureCollection)
      .catch(error=>console.warn('[MIRA Concejal] No se pudo cargar la cartografía del mini mapa:',error));
    setTimeout(()=>{if(miniMap){miniMap.invalidateSize({pan:false,animate:false});if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);}},220);
    miniMap.on('resize',()=>{if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);});
  }
  function findFeature(name){if(!featureCollection)return null;return (featureCollection.features||[]).find(f=>{const p=f.properties||{};return (p.name||p.Name||p.nombre||p.NOMBRE)===name})||null}
  function focusBarrio(name){
    selectedConcejalBarrio=String(name||'').trim();
    document.getElementById('concejalMapSelectedName').textContent=selectedConcejalBarrio||'Selecciona un barrio';
    if(!selectedConcejalBarrio){
      if(miniLayer)miniLayer.eachLayer(layer=>layer.setStyle({color:'#36dce9',weight:2,fillOpacity:.08}));
      return;
    }
    initMiniMap();populateNames();
    const mainLayer=poligonosPorNombre&&poligonosPorNombre[selectedConcejalBarrio];
    if(mainLayer&&map){try{map.fitBounds(mainLayer.getBounds(),{padding:[50,50],maxZoom:16});}catch(error){}}
    if(miniMap&&miniLayer){
      const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g,' ').trim();
      const wanted=normalize(selectedConcejalBarrio);
      let matched=null;
      miniLayer.eachLayer(layer=>{
        const p=layer.feature&&layer.feature.properties||{};
        const n=p.name||p.Name||p.nombre||p.NOMBRE||'';
        const yes=normalize(n)===wanted;
        layer.setStyle({color:yes?'#ffffff':'#36dce9',weight:yes?4:1.5,fillColor:yes?'#24cde2':'#36dce9',fillOpacity:yes?.48:.035});
        if(yes)matched=layer;
      });
      if(matched){
        selectedFeatureLayer=matched;
        try{miniMap.fitBounds(matched.getBounds(),{padding:[22,22],maxZoom:16,animate:true,duration:.35});}catch(error){}
      }
    }
  }
  function showNotice(msg,type='success'){notice.textContent=msg;notice.classList.remove('hidden');notice.style.borderColor=type==='error'?'#fb7185':'#2dd4bf';}
  function resetForm(){editingId=null;form.reset();dateInput.value=new Date().toISOString().slice(0,10);document.getElementById('concejalFormTitle').textContent='Registrar actividad';document.getElementById('saveConcejalActivityBtn').textContent='Guardar actividad';document.getElementById('cancelEditConcejalBtn').classList.add('hidden');notice.classList.add('hidden');focusBarrio('')}
  async function openModule(){document.getElementById('activitiesPlaceholder').classList.add('hidden');workspace.classList.remove('hidden');document.getElementById('landing-hero-overlay').style.display='none';document.getElementById('landingHeaderControls').style.display='none';populateNames();initMiniMap();setTimeout(()=>{if(miniMap){miniMap.invalidateSize({pan:false,animate:false});if(selectedConcejalBarrio)focusBarrio(selectedConcejalBarrio);}},260);if(!concejalBackendReady){try{await loadConcejalFromNeon()}catch(error){console.error('[MIRA Concejal] No fue posible cargar datos:',error);showNotice('No se pudo conectar con Neon: '+(error.message||'Error desconocido'),'error')}}else{renderHistory();renderCommitments();renderDashboard()}}
  function closeModule(){workspace.classList.add('hidden');if(miniMap){miniMap.remove();miniMap=null;miniLayer=null;miniTileLayer=null;selectedFeatureLayer=null;}document.getElementById('landing-hero-overlay').style.display='none';document.getElementById('landingHeaderControls').style.display='none';}
  function renderHistory(){const q=norm(document.getElementById('concejalHistorySearch').value);const from=document.getElementById('concejalFilterDateFrom').value;const to=document.getElementById('concejalFilterDateTo').value;const barrio=norm(document.getElementById('concejalFilterBarrio').value);const filtered=records.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||'')).filter(r=>(!q||norm(r.description+' '+r.barrio).includes(q))&&(!from||r.date>=from)&&(!to||r.date<=to)&&(!barrio||norm(r.barrio).includes(barrio)));document.getElementById('concejalHistoryCount').textContent=filtered.length+' de '+records.length+' registros';list.innerHTML=filtered.length?filtered.map(r=>'<article class="concejal-history-item"><h3>'+esc(r.barrio)+'</h3><div class="concejal-history-meta"><span>📅 '+esc(r.date)+'</span><span>Registro: '+esc((r.createdAt||'').slice(0,10))+'</span></div><p class="concejal-history-description">'+esc(r.description)+'</p><div class="concejal-history-actions"><button type="button" data-concejal-edit="'+esc(r.id)+'">Editar</button><button type="button" data-concejal-map="'+esc(r.barrio)+'">Ver barrio en mapa</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay coincidencias</h3><p>Ajusta la búsqueda o los filtros para consultar el historial.</p></div>';list.querySelectorAll('[data-concejal-edit]').forEach(b=>b.addEventListener('click',()=>editRecord(b.dataset.concejalEdit)));list.querySelectorAll('[data-concejal-map]').forEach(b=>b.addEventListener('click',()=>{barrioInput.value=b.dataset.concejalMap;focusBarrio(b.dataset.concejalMap);document.getElementById('concejalBarrioInput').scrollIntoView({behavior:'smooth',block:'center'});}));document.getElementById('concejalSidebarCount').textContent=records.length+' actividades registradas';renderHistoryCommitments(q,from,to,barrio); }
  function editRecord(id){const r=records.find(x=>x.id===id);if(!r)return;editingId=id;barrioInput.value=r.barrio;descriptionInput.value=r.description;dateInput.value=r.date;focusBarrio(r.barrio);document.getElementById('concejalFormTitle').textContent='Editar actividad';document.getElementById('saveConcejalActivityBtn').textContent='Guardar cambios';document.getElementById('cancelEditConcejalBtn').classList.remove('hidden');document.getElementById('concejalTitle').scrollIntoView({behavior:'smooth',block:'start'});}
  form.addEventListener('submit',async e=>{e.preventDefault();const barrio=barrioInput.value.trim();const description=descriptionInput.value.trim();const date=dateInput.value;if(!barrio||!description||!date){showNotice('Completa el barrio, la actividad y la fecha.','error');return;}const names=getNames();if(names.length&&!names.some(n=>norm(n)===norm(barrio))){showNotice('Selecciona un barrio que exista en el listado territorial.','error');return;}if(!window.MIRA_CURRENT_USER){showNotice('Inicia sesión antes de guardar.','error');return;}if(!window.MIRA_DATA){showNotice('El servicio de Neon no está disponible.','error');return;}const button=document.getElementById('saveConcejalActivityBtn');button.disabled=true;try{const payload={barrio,descripcion:description,fecha:date,actualizado_por:window.MIRA_CURRENT_USER.email||null};if(editingId)await window.MIRA_DATA.updateConcejalActivity(editingId,payload);else await window.MIRA_DATA.createConcejalActivity({...payload,creado_por:window.MIRA_CURRENT_USER.email||null});await loadConcejalFromNeon();resetForm();showNotice(editingId?'Actividad actualizada correctamente en Neon.':'Actividad guardada correctamente en Neon.','success');}catch(error){console.error('[MIRA Concejal] Error guardando actividad:',error);showNotice('No fue posible guardar en Neon: '+(error.message||'Error desconocido'),'error')}finally{button.disabled=false}});
  barrioInput.addEventListener('input',()=>{const v=barrioInput.value.trim();const exact=getNames().find(n=>norm(n)===norm(v));if(exact)focusBarrio(exact);else document.getElementById('concejalMapSelectedName').textContent=v?'Selecciona un barrio válido':'Selecciona un barrio';});
  // Presentación personalizada de sugerencias de barrio, con el mismo estilo del selector de puestos.
  // No modifica la lógica de guardado ni los filtros; solo reemplaza el desplegable nativo no estilizable.
  const barrioDropdown=document.getElementById('concejalBarrioDropdown');
  const filterBarrioInput=document.getElementById('concejalFilterBarrio');
  const filterBarrioDropdown=document.getElementById('concejalFilterBarrioDropdown');
  function renderBarrioSuggestions(input,menu,mode){
    if(!input||!menu)return;
    const query=norm(input.value.trim());
    // No desplegar todos los barrios al enfocar: exigir texto de búsqueda.
    // Reduce la lista visual y evita que el selector cubra el formulario.
    if(query.length<1){
      menu.innerHTML='<div class="mira-combobox-empty">Escribe el nombre de un barrio o sector para buscarlo.</div>';
      menu.classList.remove('hidden');
      input.setAttribute('aria-expanded','true');
      return;
    }
    const names=getNames().filter(n=>norm(n).includes(query)).slice(0,30);
    menu.innerHTML=names.length?names.map(n=>'<button type="button" class="mira-combobox-option" role="option" data-barrio-option="'+esc(n)+'">'+esc(n)+'</button>').join(''):'<div class="mira-combobox-empty">No hay barrios coincidentes</div>';
    menu.classList.remove('hidden');input.setAttribute('aria-expanded','true');
    menu.querySelectorAll('[data-barrio-option]').forEach(option=>{
      option.addEventListener('mousedown',event=>event.preventDefault());
      option.addEventListener('click',()=>{
        const selected=option.getAttribute('data-barrio-option')||'';
        input.value=selected;menu.classList.add('hidden');input.setAttribute('aria-expanded','false');
        if(mode==='register'){focusBarrio(selected);}
        else {renderHistory();}
      });
    });
  }
  function closeBarrioSuggestions(input,menu){if(menu){menu.classList.add('hidden');}if(input)input.setAttribute('aria-expanded','false');}
  if(barrioDropdown){
    barrioInput.removeAttribute('list');
    barrioInput.addEventListener('focus',()=>renderBarrioSuggestions(barrioInput,barrioDropdown,'register'));
    barrioInput.addEventListener('input',()=>renderBarrioSuggestions(barrioInput,barrioDropdown,'register'));
    barrioInput.addEventListener('keydown',event=>{if(event.key==='Escape')closeBarrioSuggestions(barrioInput,barrioDropdown);if(event.key==='ArrowDown'){event.preventDefault();barrioDropdown.querySelector('.mira-combobox-option')?.focus();}});
    barrioInput.addEventListener('blur',()=>setTimeout(()=>closeBarrioSuggestions(barrioInput,barrioDropdown),140));
  }
  if(filterBarrioInput&&filterBarrioDropdown){
    filterBarrioInput.removeAttribute('list');
    filterBarrioInput.addEventListener('focus',()=>renderBarrioSuggestions(filterBarrioInput,filterBarrioDropdown,'filter'));
    filterBarrioInput.addEventListener('input',()=>{renderBarrioSuggestions(filterBarrioInput,filterBarrioDropdown,'filter');renderHistory();});
    filterBarrioInput.addEventListener('keydown',event=>{if(event.key==='Escape')closeBarrioSuggestions(filterBarrioInput,filterBarrioDropdown);if(event.key==='ArrowDown'){event.preventDefault();filterBarrioDropdown.querySelector('.mira-combobox-option')?.focus();}});
    filterBarrioInput.addEventListener('blur',()=>setTimeout(()=>closeBarrioSuggestions(filterBarrioInput,filterBarrioDropdown),140));
  }

  // Extensión V26: compromisos, indicadores y exportación mensual compatible con Word.
  const commitmentForm=document.getElementById('concejalCommitmentForm');
  const commitmentList=document.getElementById('concejalCommitmentList');
  const commitmentNotice=document.getElementById('concejalCommitmentNotice');
  const commitmentBarrio=document.getElementById('concejalCommitmentBarrio');
  const commitmentDropdown=document.getElementById('concejalCommitmentBarrioDropdown');
  function persistCommitments(){renderCommitments();renderDashboard();renderHistoryCommitments()}
  function commitmentNoticeText(message,error=false){commitmentNotice.textContent=message;commitmentNotice.classList.remove('hidden');commitmentNotice.style.borderColor=error?'#fb7185':'#2dd4bf'}
  function renderDashboard(){const completed=commitments.filter(c=>c.status==='Cumplido').length;const achieved=commitments.filter(c=>c.achieved&&String(c.result||'').trim()).length;const total=commitments.length;const percent=total?Math.round(completed/total*100):0;document.getElementById('concejalKpiActivities').textContent=records.length;document.getElementById('concejalKpiCommitments').textContent=total;document.getElementById('concejalKpiCompleted').textContent=completed;document.getElementById('concejalKpiAchievements').textContent=achieved;document.getElementById('concejalProgressText').textContent=percent+'%';document.getElementById('concejalProgressBar').style.width=percent+'%';document.getElementById('concejalCommitmentCount').textContent=total+' compromiso'+(total===1?'':'s');}
  function renderCommitments(){if(!commitmentList)return;const q=norm(document.getElementById('concejalCommitmentSearch').value);const filtered=commitments.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).filter(c=>!q||norm([c.barrio,c.text,c.with,c.status,c.result].join(' ')).includes(q));commitmentList.innerHTML=filtered.length?filtered.map(c=>'<article class="concejal-history-item"><div class="concejal-commitment-card-head"><h3>'+esc(c.text)+'</h3><span class="concejal-status-pill" data-status="'+esc(c.status)+'">'+esc(c.status)+'</span></div><div class="concejal-history-meta"><span>🏘️ '+esc(c.barrio)+'</span><span>📅 '+esc(c.date)+'</span>'+(c.deadline?'<span>Vence: '+esc(c.deadline)+'</span>':'')+'</div><p class="concejal-history-description"><strong>Compromiso con:</strong> '+esc(c.with)+'</p><p class="concejal-history-description"><strong>Resultado obtenido:</strong> '+esc(c.result||'Sin resultado registrado')+'</p><p class="concejal-history-description"><strong>Se logró:</strong> '+(c.achieved?'Sí':'No marcado')+'</p><div class="concejal-history-actions"><button type="button" data-commitment-edit="'+esc(c.id)+'">Editar</button><button type="button" data-commitment-delete="'+esc(c.id)+'">Eliminar</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay compromisos coincidentes</h3><p>Registra un compromiso o ajusta la búsqueda.</p></div>';commitmentList.querySelectorAll('[data-commitment-edit]').forEach(b=>b.addEventListener('click',()=>editCommitment(b.dataset.commitmentEdit)));commitmentList.querySelectorAll('[data-commitment-delete]').forEach(b=>b.addEventListener('click',()=>{const item=commitments.find(c=>c.id===b.dataset.commitmentDelete);if(item&&confirm('¿Eliminar definitivamente este compromiso de Neon?')){(async()=>{try{await window.MIRA_DATA.deleteConcejalCommitment(item.id);await loadConcejalFromNeon();commitmentNoticeText('Compromiso eliminado de Neon.')}catch(error){commitmentNoticeText('No fue posible eliminar en Neon: '+(error.message||'Error desconocido'),true)}})()}}));}
  function renderHistoryCommitments(qOverride,fromOverride,toOverride,barrioOverride){
    const target=document.getElementById('concejalHistoryCommitmentList');if(!target)return;
    const q=typeof qOverride==='string'?qOverride:norm(document.getElementById('concejalHistorySearch').value);
    const from=typeof fromOverride==='string'?fromOverride:document.getElementById('concejalFilterDateFrom').value;
    const to=typeof toOverride==='string'?toOverride:document.getElementById('concejalFilterDateTo').value;
    const barrio=typeof barrioOverride==='string'?barrioOverride:norm(document.getElementById('concejalFilterBarrio').value);
    const filtered=commitments.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||b.createdAt||'').localeCompare(a.updatedAt||a.createdAt||'')).filter(c=>(!q||norm([c.text,c.barrio,c.with,c.status,c.result].join(' ')).includes(q))&&(!from||((c.date||'')>=from))&&(!to||((c.date||'')<=to))&&(!barrio||norm(c.barrio).includes(barrio)));
    const count=document.getElementById('concejalHistoryCommitmentCount');if(count)count.textContent=filtered.length+' de '+commitments.length+' compromisos';
    target.innerHTML=filtered.length?filtered.map(c=>'<article class="concejal-history-item"><div class="concejal-commitment-card-head"><h3>'+esc(c.text)+'</h3><span class="concejal-status-pill" data-status="'+esc(c.status)+'">'+esc(c.status)+'</span></div><div class="concejal-history-meta"><span>🏘️ '+esc(c.barrio)+'</span><span>📅 '+esc(c.date)+'</span>'+(c.deadline?'<span>Vence: '+esc(c.deadline)+'</span>':'')+'</div><p class="concejal-history-description"><strong>Compromiso con:</strong> '+esc(c.with)+'</p><p class="concejal-history-description"><strong>Resultado obtenido:</strong> '+esc(c.result||'Sin resultado registrado')+'</p><p class="concejal-history-description"><strong>Se logró:</strong> '+(c.achieved?'Sí':'No marcado')+'</p><div class="concejal-history-actions"><button type="button" data-history-commitment-edit="'+esc(c.id)+'">Editar</button></div></article>').join(''):'<div class="activity-empty-drive"><h3>No hay compromisos coincidentes</h3><p>Ajusta la búsqueda o registra un compromiso nuevo.</p></div>';
    target.querySelectorAll('[data-history-commitment-edit]').forEach(b=>b.addEventListener('click',()=>{setConcejalView('register');setRegisterKind('commitment');editCommitment(b.dataset.historyCommitmentEdit)}));
  }
  function resetCommitmentForm(){commitmentForm.reset();document.getElementById('concejalCommitmentId').value='';document.getElementById('concejalCommitmentDate').value=new Date().toISOString().slice(0,10);document.getElementById('saveConcejalCommitmentBtn').textContent='Guardar compromiso';document.getElementById('cancelConcejalCommitmentEditBtn').classList.add('hidden');commitmentNotice.classList.add('hidden')}
  function editCommitment(id){const c=commitments.find(x=>x.id===id);if(!c)return;document.getElementById('concejalCommitmentId').value=c.id;commitmentBarrio.value=c.barrio;document.getElementById('concejalCommitmentText').value=c.text;document.getElementById('concejalCommitmentWith').value=c.with;document.getElementById('concejalCommitmentDate').value=c.date;document.getElementById('concejalCommitmentDeadline').value=c.deadline||'';document.getElementById('concejalCommitmentStatus').value=c.status;document.getElementById('concejalCommitmentResult').value=c.result||'';document.getElementById('concejalCommitmentAchieved').checked=!!c.achieved;document.getElementById('saveConcejalCommitmentBtn').textContent='Guardar cambios';document.getElementById('cancelConcejalCommitmentEditBtn').classList.remove('hidden');commitmentForm.scrollIntoView({behavior:'smooth',block:'center'})}
  commitmentForm.addEventListener('submit',async e=>{e.preventDefault();const barrio=commitmentBarrio.value.trim();const validNames=getNames();if(validNames.length&&!validNames.some(n=>norm(n)===norm(barrio))){commitmentNoticeText('Selecciona un barrio válido de la lista territorial.',true);return}const achieved=document.getElementById('concejalCommitmentAchieved').checked;const result=document.getElementById('concejalCommitmentResult').value.trim();if(achieved&&!result){commitmentNoticeText('Describe el resultado obtenido antes de marcar “Se logró”.',true);return}if(!window.MIRA_CURRENT_USER){commitmentNoticeText('Inicia sesión antes de guardar.',true);return}const id=document.getElementById('concejalCommitmentId').value;const button=document.getElementById('saveConcejalCommitmentBtn');button.disabled=true;try{const payload={barrio,compromiso:document.getElementById('concejalCommitmentText').value.trim(),adquirido_con:document.getElementById('concejalCommitmentWith').value.trim(),fecha:document.getElementById('concejalCommitmentDate').value,fecha_limite:document.getElementById('concejalCommitmentDeadline').value||null,estado:document.getElementById('concejalCommitmentStatus').value,resultado:result||null,logrado:achieved,actualizado_por:window.MIRA_CURRENT_USER.email||null};if(id)await window.MIRA_DATA.updateConcejalCommitment(id,payload);else await window.MIRA_DATA.createConcejalCommitment({...payload,creado_por:window.MIRA_CURRENT_USER.email||null});await loadConcejalFromNeon();resetCommitmentForm();commitmentNoticeText(id?'Compromiso actualizado correctamente en Neon.':'Compromiso guardado correctamente en Neon.')}catch(error){console.error('[MIRA Concejal] Error guardando compromiso:',error);commitmentNoticeText('No fue posible guardar en Neon: '+(error.message||'Error desconocido'),true)}finally{button.disabled=false}});
  document.getElementById('cancelConcejalCommitmentEditBtn').addEventListener('click',resetCommitmentForm);
  document.getElementById('concejalCommitmentSearch').addEventListener('input',renderCommitments);
  function renderCommitmentSuggestions(){const query=norm(commitmentBarrio.value);const names=getNames().filter(n=>!query||norm(n).includes(query)).slice(0,80);commitmentDropdown.innerHTML=names.length?names.map(n=>'<button type="button" class="mira-combobox-option" role="option" data-commitment-barrio="'+esc(n)+'">'+esc(n)+'</button>').join(''):'<div class="mira-combobox-empty">No hay barrios coincidentes</div>';commitmentDropdown.classList.remove('hidden');commitmentBarrio.setAttribute('aria-expanded','true');commitmentDropdown.querySelectorAll('[data-commitment-barrio]').forEach(b=>b.addEventListener('mousedown',e=>e.preventDefault()));commitmentDropdown.querySelectorAll('[data-commitment-barrio]').forEach(b=>b.addEventListener('click',()=>{commitmentBarrio.value=b.dataset.commitmentBarrio;commitmentDropdown.classList.add('hidden');commitmentBarrio.setAttribute('aria-expanded','false')}))}
  commitmentBarrio.addEventListener('focus',renderCommitmentSuggestions);commitmentBarrio.addEventListener('input',renderCommitmentSuggestions);commitmentBarrio.addEventListener('blur',()=>setTimeout(()=>{commitmentDropdown.classList.add('hidden');commitmentBarrio.setAttribute('aria-expanded','false')},140));
  function downloadMonthlyReport(){
    const month=document.getElementById('concejalReportMonth').value;
    const includeActivities=document.getElementById('concejalReportIncludeActivities').checked;
    const includeCommitments=document.getElementById('concejalReportIncludeCommitments').checked;
    if(!month){alert('Selecciona el mes del informe.');return}
    if(!includeActivities&&!includeCommitments){alert('Selecciona Actividades, Compromisos y logros, o ambas opciones.');return}
    const monthActivities=includeActivities?records.filter(r=>(r.date||'').slice(0,7)===month).sort((a,b)=>(a.date||'').localeCompare(b.date||'')):[];
    const monthCommitments=includeCommitments?commitments.filter(c=>(c.date||'').slice(0,7)===month||(c.updatedAt||'').slice(0,7)===month).sort((a,b)=>(a.date||'').localeCompare(b.date||'')):[];
    const achievements=monthCommitments.filter(c=>c.achieved&&String(c.result||'').trim());
    const monthLabel=new Date(month+'-15T12:00:00').toLocaleDateString('es-CO',{month:'long',year:'numeric'});
    const rowsActivities=monthActivities.length?monthActivities.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.date)+'</td><td>'+esc(r.barrio)+'</td><td>'+esc(r.description)+'</td></tr>').join(''):'<tr><td colspan="4">Sin actividades registradas en este mes.</td></tr>';
    const rowsCommitments=monthCommitments.length?monthCommitments.map((c,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(c.barrio)+'</td><td>'+esc(c.text)+'</td><td>'+esc(c.with)+'</td><td>'+esc(c.status)+'</td><td>'+(c.achieved?'Sí':'No')+'</td><td>'+esc(c.result||'Sin resultado registrado')+'</td></tr>').join(''):'<tr><td colspan="7">Sin compromisos registrados o actualizados en este mes.</td></tr>';
    const summary='<div class="summary">'+(includeActivities?'<div><strong>Actividades</strong><br>'+monthActivities.length+'</div>':'')+(includeCommitments?'<div><strong>Compromisos</strong><br>'+monthCommitments.length+'</div><div><strong>Cumplidos</strong><br>'+monthCommitments.filter(c=>c.status==='Cumplido').length+'</div><div><strong>Logros registrados</strong><br>'+achievements.length+'</div>':'')+'</div>';
    const activitiesSection=includeActivities?'<h2>Actividades realizadas</h2><table><thead><tr><th>#</th><th>Fecha</th><th>Barrio/sector</th><th>Actividad</th></tr></thead><tbody>'+rowsActivities+'</tbody></table>':'';
    const commitmentsSection=includeCommitments?'<h2>Compromisos y seguimiento</h2><table><thead><tr><th>#</th><th>Barrio/sector</th><th>Compromiso</th><th>Adquirido con</th><th>Estado</th><th>¿Se logró?</th><th>Resultado obtenido</th></tr></thead><tbody>'+rowsCommitments+'</tbody></table><h2>Logros del periodo</h2>'+(achievements.length?'<ul>'+achievements.map(c=>'<li><strong>'+esc(c.barrio)+' — '+esc(c.text)+':</strong> '+esc(c.result)+'</li>').join('')+'</ul>':'<p>No hay logros marcados y descritos para este periodo.</p>'):'';
    const scopeLabel=includeActivities&&includeCommitments?'Actividades y compromisos':includeActivities?'Solo actividades':'Solo compromisos y logros';
    const html='<!doctype html><html><head><meta charset="utf-8"><title>Informe mensual de gestión - '+esc(monthLabel)+'</title><style>body{font-family:Arial,sans-serif;color:#1f2937;line-height:1.45}h1,h2{color:#123b5b}table{width:100%;border-collapse:collapse;margin:12px 0 24px}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;vertical-align:top;font-size:10pt}th{background:#eaf3f8}.summary{display:flex;gap:18px;flex-wrap:wrap}.summary div{border:1px solid #cbd5e1;padding:10px;min-width:130px}</style></head><body><h1>Informe mensual de gestión territorial</h1><p><strong>Periodo:</strong> '+esc(monthLabel)+'</p><p><strong>Contenido:</strong> '+scopeLabel+'</p><p>Informe generado a partir de los registros disponibles en Territorio Faca.</p>'+summary+activitiesSection+commitmentsSection+'<h2>Observaciones para revisión</h2><p>Completar aquí las conclusiones cualitativas, dificultades, articulaciones institucionales y acciones previstas para el siguiente mes.</p><p><em>Nota: este informe se genera a partir de los registros consultados desde la base centralizada Neon.</em></p></body></html>';
    const blob=new Blob(['\ufeff',html],{type:'application/msword'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='Informe_Gestion_Concejal_'+month+'_'+(includeActivities&&includeCommitments?'completo':includeActivities?'actividades':'compromisos')+'.doc';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  document.getElementById('downloadConcejalReportBtn').addEventListener('click',downloadMonthlyReport);
  const monthField=document.getElementById('concejalReportMonth');monthField.value=new Date().toISOString().slice(0,7);
  // Extend persistence/render callbacks without changing the existing activity model.
  const originalPersist=persist; persist=function(){originalPersist();renderDashboard()};
  renderCommitments();renderDashboard();

  function setConcejalView(view){
    const views={register:document.getElementById('concejalRegisterView'),history:document.getElementById('concejalHistoryView'),management:document.getElementById('concejalManagementView'),people:document.getElementById('concejalPeopleView')};
    Object.entries(views).forEach(([key,node])=>{if(node)node.classList.toggle('hidden',key!==view)});
    document.querySelectorAll('#concejalWorkspace [data-concejal-view]').forEach(btn=>{const active=btn.dataset.concejalView===view;btn.classList.toggle('is-active',active);btn.setAttribute('aria-current',active?'page':'false')});
    if(view==='history'){renderHistory();const f=document.getElementById('concejalHistorySearch');if(f)setTimeout(()=>f.focus({preventScroll:true}),80)}
    if(view==='management'){renderDashboard();renderCommitments()}
    if(view==='people'){loadConcejalPeople()}
    if(view==='register'){const kind=document.querySelector('#concejalWorkspace [data-register-kind].is-active')?.dataset.registerKind||'activity';setRegisterKind(kind);}
    if(miniMap)setTimeout(()=>miniMap.invalidateSize(),120);
  }
  function setRegisterKind(kind){
    const activity=kind==='activity';
    document.getElementById('concejalActivityRegisterPane').classList.toggle('hidden',!activity);
    document.getElementById('concejalCommitmentRegisterPane').classList.toggle('hidden',activity);
    document.querySelectorAll('#concejalWorkspace [data-register-kind]').forEach(btn=>{const active=btn.dataset.registerKind===kind;btn.classList.toggle('is-active',active);btn.setAttribute('aria-selected',active?'true':'false')});
    if(!activity){renderCommitmentSuggestions();setTimeout(()=>commitmentBarrio.focus({preventScroll:true}),50)}
    else if(miniMap)setTimeout(()=>miniMap.invalidateSize(),120);
  }
  let concejalPeopleCache=[];
  let concejalPeopleRequest=0;
  function concejalPersonNotice(message,isError=false){
    const notice=document.getElementById('concejalPeopleNotice');
    if(!notice)return;
    notice.textContent=message;
    notice.classList.remove('hidden');
    notice.style.borderColor=isError?'#fb7185':'#2dd4bf';
  }
  function renderConcejalPeople(query=''){
    const body=document.getElementById('concejalPeopleBody');
    const count=document.getElementById('concejalPeopleCount');
    if(!body||!count)return;
    const term=String(query||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const rows=concejalPeopleCache.filter(p=>{
      const full=[p.nombres,p.apellidos,p.cedula,p.telefono,p.puesto_votacion,p.mesa_votacion].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      return !term||full.includes(term);
    });
    count.textContent=rows.length+' personas externas';
    body.innerHTML=rows.length?rows.map(p=>{
      const name=[p.nombres,p.apellidos].filter(Boolean).join(' ')||'Sin nombre';
      return '<tr><td>'+esc(name)+'</td><td>'+esc(p.cedula||'—')+'</td><td>'+esc(p.telefono||'—')+'</td><td>'+esc(p.puesto_votacion||'—')+'</td><td>'+esc(p.mesa_votacion||'—')+'</td><td>'+(p.activo===false?'Inactivo':'Activo')+'</td><td><button type="button" class="activity-row-btn" data-concejal-person-edit="'+esc(p.id)+'">Editar</button></td></tr>';
    }).join(''):'<tr><td colspan="7">No hay personas externas que coincidan con la búsqueda.</td></tr>';
    body.querySelectorAll('[data-concejal-person-edit]').forEach(btn=>btn.addEventListener('click',()=>editConcejalPerson(btn.dataset.concejalPersonEdit)));
  }
  async function loadConcejalPeople(){
    const body=document.getElementById('concejalPeopleBody');
    const search=document.getElementById('concejalPeopleSearch');
    const request=++concejalPeopleRequest;
    try{
      if(!window.MIRA_DATA||typeof window.MIRA_DATA.listPeople!=='function')throw new Error('La conexión con la base central de personas no está disponible.');
      if(body)body.innerHTML='<tr><td colspan="7">Consultando censo…</td></tr>';
      concejalPeopleNotice('Consultando la base centralizada…');
      const rows=await window.MIRA_DATA.listPeople({limit:1000,tipoParticipacion:'externo'});
      if(request!==concejalPeopleRequest)return;
      concejalPeopleCache=Array.isArray(rows)?rows:[];
      renderConcejalPeople(search?.value||'');
      document.getElementById('concejalPeopleNotice').classList.add('hidden');
    }catch(error){
      if(request!==concejalPeopleRequest)return;
      if(body)body.innerHTML='<tr><td colspan="7">No fue posible consultar el censo.</td></tr>';
      concejalPersonNotice('Error al consultar Neon: '+(error.message||'Error desconocido'),true);
      console.error('[MIRA Concejal] Error consultando censo:',error);
    }
  }
  function resetConcejalPersonForm(){
    const form=document.getElementById('concejalPersonForm');
    if(form)form.reset();
    document.getElementById('concejalPersonId').value='';
    document.getElementById('concejalPersonFormTitle').textContent='Registrar persona externa';
    document.getElementById('saveConcejalPersonBtn').textContent='Guardar persona externa';
    document.getElementById('cancelConcejalPersonEditBtn').classList.add('hidden');
  }
  function editConcejalPerson(id){
    const p=concejalPeopleCache.find(x=>x.id===id);
    if(!p)return;
    document.getElementById('concejalPersonId').value=p.id;
    document.getElementById('concejalPersonCedula').value=p.cedula||'';
    document.getElementById('concejalPersonNames').value=p.nombres||'';
    document.getElementById('concejalPersonSurnames').value=p.apellidos||'';
    document.getElementById('concejalPersonPhone').value=p.telefono||'';
    document.getElementById('concejalPersonEmail').value=p.correo||'';
    document.getElementById('concejalPersonAge').value=p.edad??'';
    document.getElementById('concejalPersonPollingPlace').value=p.puesto_votacion||'';
    document.getElementById('concejalPersonPollingTable').value=p.mesa_votacion||'';
    document.getElementById('concejalPersonNotes').value=p.observaciones||'';
    document.getElementById('concejalPersonConsent').checked=true;
    document.getElementById('concejalPersonFormTitle').textContent='Editar persona externa';
    document.getElementById('saveConcejalPersonBtn').textContent='Guardar cambios';
    document.getElementById('cancelConcejalPersonEditBtn').classList.remove('hidden');
    document.getElementById('concejalPersonForm').scrollIntoView({behavior:'smooth',block:'start'});
  }
  const concejalPersonForm=document.getElementById('concejalPersonForm');
  if(concejalPersonForm)concejalPersonForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=document.getElementById('saveConcejalPersonBtn');
    if(!document.getElementById('concejalPersonConsent').checked){concejalPersonNotice('Debes confirmar la autorización de tratamiento de datos antes de guardar.',true);return;}
    const id=document.getElementById('concejalPersonId').value;
    const cedula=document.getElementById('concejalPersonCedula').value.replace(/\D/g,'');
    const names=document.getElementById('concejalPersonNames').value.trim();
    const surnames=document.getElementById('concejalPersonSurnames').value.trim();
    if(!cedula||!names||!surnames){concejalPersonNotice('Cédula, nombres y apellidos son obligatorios.',true);return;}
    button.disabled=true;
    try{
      const found=await window.MIRA_DATA.listPeople({cedula,limit:1});
      const existing=found?.[0];
      const payload={
        cedula,nombres:names,apellidos:surnames,
        telefono:document.getElementById('concejalPersonPhone').value.trim()||null,
        correo:document.getElementById('concejalPersonEmail').value.trim()||null,
        edad:document.getElementById('concejalPersonAge').value?Number(document.getElementById('concejalPersonAge').value):null,
        puesto_votacion:document.getElementById('concejalPersonPollingPlace').value.trim()||null,
        mesa_votacion:document.getElementById('concejalPersonPollingTable').value.trim()||null,
        tipo_participacion:'externo',
        observaciones:[document.getElementById('concejalPersonNotes').value.trim(), 'Autorización de tratamiento de datos confirmada en formulario el '+new Date().toLocaleString('es-CO')].filter(Boolean).join('\n'),
        actualizado_por:window.MIRA_CURRENT_USER?.email||null,
        activo:true
      };
      if(id){
        await window.MIRA_DATA.updatePerson(id,payload);
      }else if(existing){
        if(!confirm('Esta cédula ya existe en la base central. ¿Deseas actualizar esa ficha y clasificarla como EXTERNA para incluirla en el censo?'))return;
        await window.MIRA_DATA.updatePerson(existing.id,payload);
      }else{
        await window.MIRA_DATA.createPerson({...payload,creado_por:window.MIRA_CURRENT_USER?.email||null});
      }
      resetConcejalPersonForm();
      await loadConcejalPeople();
      concejalPersonNotice('La persona externa quedó guardada en la base centralizada.');
    }catch(error){
      concejalPersonNotice('No fue posible guardar la persona: '+(error.message||'Error desconocido'),true);
      console.error('[MIRA Concejal] Error guardando persona:',error);
    }finally{button.disabled=false;}
  });
  document.getElementById('cancelConcejalPersonEditBtn').addEventListener('click',resetConcejalPersonForm);
  document.getElementById('clearConcejalPersonFormBtn').addEventListener('click',resetConcejalPersonForm);
  document.getElementById('concejalPeopleSearch').addEventListener('input',()=>renderConcejalPeople(document.getElementById('concejalPeopleSearch').value));
  document.getElementById('refreshConcejalPeopleBtn').addEventListener('click',loadConcejalPeople);
  async function openConcejalView(view){await openModule();setConcejalView(view);setTimeout(()=>{if(view==='register'&&document.querySelector('#concejalWorkspace [data-register-kind].is-active')?.dataset.registerKind==='activity'){const field=document.getElementById('concejalBarrioInput');if(field)field.focus({preventScroll:true});}if(miniMap)miniMap.invalidateSize();},180)}
  document.getElementById('openConcejalRegisterBtn').addEventListener('click',()=>openConcejalView('register'));
  document.getElementById('openConcejalHistoryBtn').addEventListener('click',()=>openConcejalView('history'));
  document.getElementById('openConcejalManagementBtn').addEventListener('click',()=>openConcejalView('management'));
  document.getElementById('openConcejalPeopleBtn').addEventListener('click',()=>openConcejalView('people'));
  document.querySelectorAll('#concejalWorkspace [data-concejal-view]').forEach(btn=>btn.addEventListener('click',()=>setConcejalView(btn.dataset.concejalView)));
  document.querySelectorAll('#concejalWorkspace [data-register-kind]').forEach(btn=>btn.addEventListener('click',()=>setRegisterKind(btn.dataset.registerKind)));
  setConcejalView('register'); setRegisterKind('activity');
  document.getElementById('closeConcejalModuleBtn').addEventListener('click',closeModule);document.getElementById('cancelEditConcejalBtn').addEventListener('click',resetForm);
  window.addEventListener('mira:open-concejal-history',()=>{populateNames();initMiniMap();renderHistory();setTimeout(()=>miniMap&&miniMap.invalidateSize(),120)});
  ['concejalHistorySearch','concejalFilterDateFrom','concejalFilterDateTo','concejalFilterBarrio'].forEach(id=>document.getElementById(id).addEventListener('input',renderHistory));document.getElementById('resetConcejalFiltersBtn').addEventListener('click',()=>{['concejalHistorySearch','concejalFilterDateFrom','concejalFilterDateTo','concejalFilterBarrio'].forEach(id=>document.getElementById(id).value='');renderHistory()});
  // Expose a read-only accessor for the territorial popup to read the latest activity.
  window.MiraConcejalActivities={getLatestForBarrio:function(name){return records.filter(r=>norm(r.barrio)===norm(name)).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0]||null;},getAll:function(){return records.slice()}};
  // Sincronización entre dispositivos: consulta Neon periódicamente mientras el módulo está abierto.
  // Evita repintar los formularios si el usuario está escribiendo o editando un registro.
  const concejalSyncInterval=setInterval(()=>{
    if(document.hidden||workspace.classList.contains('hidden')||!window.MIRA_CURRENT_USER||concejalLoading)return;
    const active=document.activeElement;
    const isTyping=active&&(
      active.tagName==='INPUT'||
      active.tagName==='TEXTAREA'||
      active.tagName==='SELECT'||
      active.isContentEditable
    );
    if(isTyping&&((form&&form.contains(active))||(commitmentForm&&commitmentForm.contains(active))))return;
    loadConcejalFromNeon().catch(error=>console.warn('[MIRA Concejal] Sincronización automática pendiente:',error));
  },10000);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!workspace.classList.contains('hidden')){
      if(miniMap)miniMap.invalidateSize();
      if(window.MIRA_CURRENT_USER&&!concejalLoading)loadConcejalFromNeon().catch(error=>console.warn('[MIRA Concejal] No se pudo actualizar al volver a la pestaña:',error));
    }
  });
  document.getElementById('concejalActivityDate').value=new Date().toISOString().slice(0,10);populateNames();renderHistory();renderCommitments();renderDashboard();
})();
