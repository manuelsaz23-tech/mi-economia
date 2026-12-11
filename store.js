'use strict';
// Snapshot único, transacción atómica y control optimista de concurrencia.
const Store=(()=>{
const name='mieco-i1', version=1, enc=new TextEncoder(), dec=new TextDecoder();
const defaultCats={gasto:['Vivienda','Alimentación','Suministros','Transporte','Seguros','Ocio','Salud','Compras','Otros'],ingreso:['Nómina','Pensión','Alquiler','Otros ingresos']};
// Los snapshots son árboles JSON. La alternativa cubre motores sin structuredClone.
const copy=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value));
const fresh=()=>({schema:1, data:[],cats:copy(defaultCats),fund:0,contribution:0,targetMonths:6,manualBase:null,complete:[],id:0,associations:[]});
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000000;
const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s>='1900-01-01'&&s<=localDate()&&!Number.isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function localDate(d=new Date()){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const clean=(s,n)=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
function validateAssociations(s) {
  if (!Object.prototype.hasOwnProperty.call(s,'associations')) return {...s, associations:[]};
  if (!Array.isArray(s.associations) || s.associations.length>500)
    throw Error('Número de asociaciones no válido.');
  const seen=new Set();
  for (const a of s.associations) {
    if (!a || Object.keys(a).sort().join(',')!=='cat,essential,key,nature,type' ||
        !['gasto','ingreso'].includes(a.type) || !s.cats[a.type].includes(a.cat) ||
        !clean(a.key,100) || /[\p{Cc}\p{Cf}]/u.test(a.key) || a.key!==Interpreter.key(a.key) ||
        typeof a.essential!=='boolean' ||
        (a.type==='gasto' ? !['fijo','variable'].includes(a.nature) : a.nature!=='' || a.essential))
      throw Error('Clasificación recordada no válida.');
    const id=a.type+'|'+a.key;
    if(seen.has(id)) throw Error('Clasificación recordada duplicada.');
    seen.add(id);
  }
  return s;
}
function onlyKeys(obj,names) {
  return obj && Object.keys(obj).every(k=>names.includes(k));
}
function validate(s){if(!s||s.schema!==1||!Array.isArray(s.data)||s.data.length>100000||!s.cats||!money(s.fund)||!money(s.contribution)||!([3,6,9,12].includes(s.targetMonths))||!(s.manualBase===null||money(s.manualBase))||!Array.isArray(s.complete)||!Number.isSafeInteger(s.id)||s.id<0)throw Error('Formato de datos no válido.');for(const k of ['gasto','ingreso']){let a=s.cats[k];if(!Array.isArray(a)||!a.length||a.length>200||a.some(c=>!clean(c,60))||new Set(a.map(c=>c.toLocaleLowerCase('es'))).size!==a.length)throw Error('Categorías no válidas.');}let ids=new Set();for(const t of s.data){if(!t||!Number.isSafeInteger(t.id)||t.id<1||t.id>s.id||ids.has(t.id)||!dateOK(t.date)||!clean(t.concept,100)||!['gasto','ingreso'].includes(t.type)||!s.cats[t.type].includes(t.cat)||!money(t.amount)||t.amount===0||typeof t.essential!=='boolean'||(t.type==='gasto'?!['fijo','variable'].includes(t.nature):t.nature!==''||t.essential)||t.source!=='manual')throw Error('Movimiento no válido.');ids.add(t.id);}if(s.complete.length>1500||new Set(s.complete).size!==s.complete.length||s.complete.some(m=>typeof m!=='string'||!dateOK(m+'-01')||m>=localDate().slice(0,7)))throw Error('Meses confirmados no válidos.');if (!onlyKeys(s,['schema','data','cats','fund','contribution','targetMonths','manualBase','complete','id','associations']) ||
    !onlyKeys(s.cats,['gasto','ingreso']) ||
    s.data.some(t=>!onlyKeys(t,['id','date','concept','cat','amount','type','nature','essential','source'])))
    throw Error('La copia contiene campos desconocidos.');
  return validateAssociations(s);}
let db;function open(){return new Promise((resolve,reject)=>{let r=indexedDB.open(name,version);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Cierra las otras ventanas de MI ECONOMÍA.'));r.onsuccess=()=>{db=r.result;db.onversionchange=()=>db.close();resolve()}})}
function read(){return new Promise((resolve,reject)=>{let r=db.transaction('state').objectStore('state').get('main');r.onsuccess=()=>resolve(r.result||{rev:0,snapshot:fresh()});r.onerror=()=>reject(r.error)})}
function write(s,rev){validate(s);return new Promise((resolve,reject)=>{let tx=db.transaction('state','readwrite'),os=tx.objectStore('state'),r=os.get('main'),err;tx.oncomplete=()=>resolve(rev+1);tx.onabort=()=>reject(err||tx.error||Error('No se pudo guardar.'));r.onsuccess=()=>{if((r.result?.rev||0)!==rev){err=Error('Los datos cambiaron en otra ventana. Recarga antes de continuar.');tx.abort();return}os.put({rev:rev+1,snapshot:s},'main')};})}
const b64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const aad=enc.encode('MIECO-backup-v1');async function key(p,salt){let base=await crypto.subtle.importKey('raw',enc.encode(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encrypt(s,p){validate(s);if(typeof p!=='string'||p.length<12||p.length>1024)throw Error('Usa una contraseña de 12 caracteres como mínimo.');let salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),k=await key(p,salt),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},k,enc.encode(JSON.stringify(s)));return JSON.stringify({format:'MIECO-backup',version:1,kdf:'PBKDF2-SHA256',iterations:600000,cipher:'AES-256-GCM',salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(cipher))})}
async function decrypt(raw,p){if(raw.length>50000000||typeof p!=='string'||p.length>1024)throw Error('Copia demasiado grande o contraseña no válida.');let e=JSON.parse(raw);if(e.format!=='MIECO-backup'||e.version!==1||e.kdf!=='PBKDF2-SHA256'||e.iterations!==600000||e.cipher!=='AES-256-GCM')throw Error('Formato de copia incompatible.');let salt=un64(e.salt),iv=un64(e.iv);if(salt.length!==16||iv.length!==12)throw Error('Copia no válida.');let k=await key(p,salt),plain;try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},k,un64(e.data))}catch{throw Error('Contraseña incorrecta o copia alterada.')}return validate(JSON.parse(dec.decode(plain)))}
function csv(s){const cell=x=>'"'+String(x).replace(/^[\s\uFEFF]*[=+\-@\t\r\n]/,"'$&").replace(/"/g,'""')+'"';return '\uFEFF'+[['Fecha','Tipo','Concepto','Categoría','Importe EUR','Naturaleza','Esencial'],...s.data.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id).map(t=>[t.date,t.type,t.concept,t.cat,(t.amount/100).toFixed(2).replace('.',','),t.nature,t.type==='gasto'?(t.essential?'Sí':'No'):''])].map(r=>r.map(cell).join(';')).join('\r\n')}
return{copy,fresh,validate,localDate,open,read,write,encrypt,decrypt,csv};})();
