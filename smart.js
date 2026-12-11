'use strict';
const Smart = (() => {
  const panel=`<section class="card smart-panel" aria-labelledby="smartTitle">
    <h2 id="smartTitle">Registro inteligente</h2>
    <label for="phrase">Escribe o dicta un movimiento en euros</label>
    <textarea id="phrase" rows="2" autocomplete="off" spellcheck="false" autocorrect="off" placeholder="Ayer pagué 35 euros de luz"></textarea>
    <p class="muted">Usa el dictado del dispositivo con las conexiones desactivadas. También puedes escribir o pegar la frase.</p>
    <div class="actions"><button type="button" id="interpret" class="primary">Interpretar</button><button type="button" id="discard">Cancelar</button></div>
    <p id="smartMessage" role="status" aria-live="polite"></p>
    <details><summary>Cómo usar el dictado local</summary>
    <p><strong>Android.</strong> Prepara el idioma español para dictado sin conexión en el teclado compatible. Activa el modo avión, apaga el wifi y pulsa el micrófono del teclado con el cursor en este campo.</p>
    <p><strong>iPhone.</strong> Habilita Dictado en los ajustes del teclado. Comprueba que el español funciona con wifi y datos móviles desconectados. Usa el micrófono del teclado.</p>
    <p><strong>Windows.</strong> Prepara Acceso por voz en español. Desconecta wifi y Ethernet y dicta en este campo de Edge. Windows + H queda excluido.</p>
    <p>Revisa las opciones de aprendizaje, mejora del dictado y envío del teclado o sistema. Si la configuración local es incierta, utiliza texto escrito. La app carece de acceso al audio y al tráfico del teclado.</p></details></section>`;
  const messages={formato:'Usa una frase de hasta 500 caracteres, sin signos de operación ni controles.',
    incierto:'La frase admite varias interpretaciones. Indica un solo movimiento ya realizado.',
    operacion:'Los traspasos y devoluciones quedan fuera del registro inteligente.',
    futuro:'Indica un movimiento ya realizado, con fecha de hoy o anterior.',
    moneda:'El registro admite solo euros.', fecha:'Indica una sola fecha válida de hoy o anterior.',
    ausente:'Falta el importe del movimiento.', ambigua:'Fracción ambigua. Escribe 05 o cinco céntimos si son cinco céntimos.',
    fraccion:'Fracción inválida. Indica una sola fracción de 00 a 99 céntimos.',
    multiple:'Indica un único importe para un solo movimiento.', importe:'Revisa el importe positivo en euros y sus céntimos.',
    concepto:'Añade un concepto de hasta 100 caracteres.'};
  function fillSelect(id,value) {
    const el=$(id);
    if(!el.querySelector('option[value=""]')) el.insertBefore(new Option('Seleccionar…',''),el.firstChild);
    el.required=true;
    el.value=value===null?'':String(value);
  }
  function bind() {
    const form=$('entry'), input=$('phrase'), message=$('smartMessage');
    form.hidden=true;
    form.autocomplete='off';
    const rememberLabel=document.createElement('label');
    rememberLabel.className='remember';
    rememberLabel.innerHTML='<input type="checkbox" id="remember"> Recordar esta clasificación';
    form.querySelector('.actions').before(rememberLabel);
    const fields=document.createElement('div');
    fields.id='proposalFields';
    const title=form.querySelector('h2');
    while(title.nextElementSibling && title.nextElementSibling!==rememberLabel) {
      fields.append(title.nextElementSibling);
    }
    title.after(fields);
    const review=document.createElement('div');
    review.innerHTML='<p id="proposalSummary"></p><p id="comparison" role="status"></p><label id="ackLabel" class="remember" hidden><input type="checkbox" id="ackAmount"> He revisado este importe anómalo y quiero mantenerlo</label><button type="button" class="link" id="editProposal">Editar propuesta</button>';
    title.after(review);
    const ack=$('ackAmount'), submit=form.querySelector('[type=submit]');
    let interpreted=null, lastSignature=null, reading=false;
    function values() {
      return {type:$('type').value,concept:$('concept').value.trim(),date:$('date').value,
        amount:Math.round(Number($('amount').value)*100)};
    }
    function refresh() {
      if(interpreted===null) return;
      const c=values(), result=Anomaly.evaluate(c,data);
      const signature=JSON.stringify([rev,c,result]);
      if(lastSignature!==signature) ack.checked=false;
      lastSignature=signature;
      const signed=(c.type==='gasto'?'−':c.type==='ingreso'?'+':'')+(c.amount>0?euro(c.amount):'Importe pendiente');
      const labels=[signed,c.type||'Tipo pendiente',c.concept||'Concepto pendiente',c.date||'Fecha pendiente',$('cat').value||'Categoría pendiente'];
      if(c.type==='gasto') labels.push($('nature').value||'Naturaleza pendiente',
        {true:'Esencial',false:'No esencial'}[$('essential').value]||'Esencialidad pendiente');
      $('proposalSummary').textContent=labels.join(' · ');
      const median=new Intl.NumberFormat('es-ES',{minimumFractionDigits:2,maximumFractionDigits:3}).format(result.medianCents/100);
      $('comparison').textContent=result.status==='insufficient'
        ? 'Histórico insuficiente ('+result.count+' de 5 comparables necesarios). Revisa el importe.'
        : (result.status==='warning'?'Importe anómalo: '+signed+'. ':'')+'Mediana de '+result.count+' movimientos comparables: '+median+' €. '+(result.status==='warning'?'Alcanza el triple y supera la mediana en al menos 100 €.':'Revisa el importe antes de confirmar.');
      $('ackLabel').hidden=result.status!=='warning';
      $('comparison').className=result.status==='warning'?'issue':'muted';
      submit.disabled=result.status==='warning'&&!ack.checked;
    }
    $('editProposal').onclick=()=>{fields.hidden=false;$('editProposal').hidden=true;$('type').focus()};
    fields.addEventListener('input',refresh);
    fields.addEventListener('change',refresh);
    ack.onchange=refresh;
    function clearProposal() {
      interpreted=null; lastSignature=null; ack.checked=false; submit.disabled=false; form.hidden=true; form.reset(); $('remember').checked=false;
      message.textContent='';
    }
    input.oninput=()=>{clearProposal();input.removeAttribute('aria-invalid')};
    $('discard').onclick=()=>go('Inicio');
    function classifications(type,candidate={}) {
      const categories=cats[type]||[];
      $('cat').options.length=0;
      for(const c of categories) $('cat').add(new Option(c,c));
      fillSelect('cat',candidate.cat??null);
      const expense=type==='gasto';
      $('expenseFields').hidden=!expense;
      for(const name of ['nature','essential']) {
        fillSelect(name,candidate[name]??null);
        $(name).disabled=!expense;
      }
    }
    $('type').onchange=()=>{
      const type=$('type').value;
      const rule=associations.find(a=>a.type===type && a.key===Interpreter.key($('concept').value));
      classifications(type,rule||{});
      if(rule) message.textContent='Clasificación recordada. Revísala antes de guardar.';
    };
    $('cat').onchange=()=>{};
    $('interpret').onclick=()=>{
      clearProposal();
      const {candidate,issues,suggestions}=Interpreter.interpret(input.value,{date:Store.localDate(),cats,associations});
      const hard=issues.find(i=>i.code!=='seleccionar' && i.severity==='block');
      if(hard) {
        input.setAttribute('aria-invalid','true');
        message.className='issue'; message.textContent=messages[hard.code]+' Corrige la frase o abre Registro manual.';
        input.focus(); return;
      }
      input.removeAttribute('aria-invalid');
      interpreted=input.value;
      fillSelect('type',candidate.type);
      $('amount').value=(candidate.amount/100).toFixed(2);
      $('date').max=Store.localDate();
      $('date').value=candidate.date;
      $('concept').value=candidate.concept;
      classifications(candidate.type,candidate);
      message.className='muted';
      const dateLabel=suggestions.date==='hoy'?'Fecha de hoy por defecto. ':'';
      const source=suggestions.classification==='asociacion'?'Clasificación recordada. ':suggestions.classification==='regla'?'Clasificación sugerida por regla local. ':'';
      message.textContent=dateLabel+source+(issues.length?'Completa los campos que indican «Seleccionar…» y revisa la propuesta.':'Revisa la propuesta antes de guardarla.');
      fields.hidden=!issues.length; $('editProposal').hidden=!fields.hidden; form.hidden=false; refresh();
      form.querySelector('h2').tabIndex=-1;
      form.querySelector('h2').focus();
    };
    input.setAttribute('aria-describedby','smartMessage');
    form.addEventListener('keydown',e=>{
      if(e.key==='Enter' && (e.target.tagName!=='BUTTON' || e.target.type==='submit')) e.preventDefault();
    });
    return {
      async confirm(e) {
        if(reading) return false;
        if(form.hidden || input.value!==interpreted || e.submitter!==form.querySelector('[type="submit"]')) return false;
        const amount=$('amount');
        if(!/^\d+(?:\.\d{1,2})?$/.test(amount.value)) {
          message.textContent='Escribe un importe en euros con un máximo de dos decimales.';
          amount.focus();return false;
        }
        if(Interpreter.key($('concept').value)===Interpreter.key(input.value)) {
          message.textContent='Usa un concepto breve distinto de la frase dictada.'; $('concept').focus(); return false;
        }
        if(!form.reportValidity()) return false;
        refresh();
        if(submit.disabled) return false;
        const reviewed=JSON.stringify([interpreted,values(),$('cat').value,$('nature').value,$('essential').value,ack.checked]);
        reading=true;
        try {
          const latest=await Store.read();
          if(!form.isConnected || form.hidden || reviewed!==JSON.stringify([interpreted,values(),$('cat').value,$('nature').value,$('essential').value,ack.checked])) return false;
          if(latest.rev!==rev) {
            const previous={cat:$('cat').value,nature:$('nature').value,essential:$('essential').value};
            load(latest.snapshot,keys[month]);rev=latest.rev;
            classifications($('type').value,previous);
            if(!$('cat').value){fields.hidden=false;$('editProposal').hidden=true}
            refresh();
            message.textContent='Los datos cambiaron en otra ventana. Revisa la propuesta y vuelve a confirmar.';
            flash(message.textContent);return false;
          }
          refresh();
          return !submit.disabled;
        } catch(error) {
          flash('No guardado: '+error.message);return false;
        } finally {reading=false}
      },
      remember(next,item) {
        if(!$('remember').checked) return true;
        const {type,cat,nature,essential}=item;
        const key=Interpreter.key(item.concept);
        const index=next.associations.findIndex(a=>a.type===type && a.key===key);
        if(index<0 && next.associations.length>=500) {
          message.textContent='Ya hay 500 clasificaciones. Desmarca «Recordar esta clasificación» para guardar solo el movimiento.';
          $('remember').focus(); return false;
        }
        const rule={type,key,cat,nature,essential};
        if(index<0) next.associations.push(rule); else next.associations[index]=rule;
        return true;
      }
    };
  }
  let workerState='Modo offline no disponible.';
  function showState(value) {
    workerState=value;
    if($('workerState')) $('workerState').textContent=value;
  }
  function settings() {
    showState(workerState);
    const box=$('learnedRules');
    box.innerHTML='<h2>Clasificaciones recordadas</h2>';
    if(!associations.length) {
      const p=document.createElement('p');p.textContent='Todavía no hay clasificaciones recordadas.';box.append(p);return;
    }
    for(const [index,a] of associations.entries()) {
      const row=document.createElement('div'), label=document.createElement('span'), btn=document.createElement('button');
      row.className='rule-row';
      label.textContent=a.key+' · '+a.type+' · '+a.cat+(a.type==='gasto'?' · '+a.nature+' · '+(a.essential?'esencial':'no esencial'):'');
      btn.textContent='Olvidar';btn.className='link';btn.setAttribute('aria-label','Olvidar '+a.key+' ('+a.type+')');
      btn.onclick=async()=>{const next=snapshot();next.associations.splice(index,1);if(await commit(next))render()};
      row.append(label,btn);box.append(row);
    }
    const all=document.createElement('button');all.textContent='Olvidar todas';
    all.onclick=async()=>{if(!confirm('¿Olvidar todas las clasificaciones recordadas?'))return;const next=snapshot();next.associations=[];if(await commit(next))render()};
    box.append(all);
  }
  function notice() {
    showState('Actualización pendiente. Cierra las ventanas de la aplicación para completarla.');
    $('updateNote').hidden=false;
    $('updateNote').textContent='Hay una actualización. Termina el registro actual, cierra todas las ventanas de MI ECONOMÍA y vuelve a abrirla.';
  }
  async function versionCheck() {
    if(!('serviceWorker' in navigator)) {flash('Modo offline no disponible.');return}
    const sw=navigator.serviceWorker;
    let registration;
    try {registration=await sw.register('sw.js',{updateViaCache:'none'})}
    catch(error) {
      registration=await sw.getRegistration();
      if(!sw.controller){flash('No se ha activado el modo offline.');return}
    }
    async function checkController() {
      const controller=sw.controller;
      if(!controller) {showState('Modo offline no disponible.');return}
      const current=await new Promise(resolve=>{
        const channel=new MessageChannel();
        const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value)};
        const timer=setTimeout(()=>finish(false),1500);
        channel.port1.onmessage=e=>finish(e.data==='mieco-i2-v0.2');
        controller.postMessage('mieco-version',[channel.port2]);
      });
      if(!current) {notice();throw Error('Actualización pendiente. Cierra todas las ventanas de la aplicación y vuelve a abrirla.')}
      if(registration?.waiting) notice();
      else showState('Modo offline disponible. Worker activo de I2 · v0.2.');
    }
    sw.addEventListener('controllerchange',()=>checkController().catch(notice));
    if(registration?.waiting) notice();
    registration?.addEventListener('updatefound',()=>{
      const worker=registration.installing;
      worker?.addEventListener('statechange',()=>{if(worker.state==='installed' && sw.controller)notice()});
    });
    await checkController();
  }
  window.addEventListener('pagehide',()=>{
    if($('phrase')) { $('phrase').value=''; go('Inicio') }
  });
  return {panel,bind,settings,versionCheck};
})();
