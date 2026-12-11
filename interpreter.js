'use strict';
// Componente puro. La fecha de referencia es obligatoria y pertenece al llamador.
const Interpreter = (() => {
  const fold = value => value.normalize('NFKC').trim().replace(/\s+/gu, ' ')
    .toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
  // En las claves de comercio se distinguen ñ y n, incluso al ignorar los acentos.
  const key = value => value.normalize('NFKC').trim().replace(/\s+/gu,' ')
    .toLocaleLowerCase('es').normalize('NFD').replace(/n\u0303/g,'ñ').replace(/\p{M}/gu,'');
  const small = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve'.split(' ');
  const values = new Map(small.map((w,i) => [w,i]));
  for (const [w,n] of [['un',1],['una',1],['veintiun',21],['veintiuna',21]]) values.set(w,n);
  'treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' ').forEach((w,i) => values.set(w,30+10*i));
  'cien doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos'.split(' ').forEach((w,i) => {
    values.set(w,100*(i+1)); values.set(w.replace(/os$/,'as'),100*(i+1));
  });
  values.set('ciento',100);
  const numberWord = [...values.keys(),'millones','millon','mil'].sort((a,b)=>b.length-a.length).join('|');
  const words = '(?:'+numberWord+')(?: (?:y )?(?:'+numberWord+'))*';
  const digits = '[+−-]?\\d+(?:[.,]\\d+)*';
  const quantity = '(?:'+digits+'|'+words+'\\b)';
  const moneyPattern = new RegExp('\\b('+quantity+')(?: *(euros?\\b|eur\\b|€|centimos?\\b))?(?: (?:con|y) ('+quantity+')(?: (centimos?)\\b)?)?', 'g');
  function underThousand(tokens) {
    if (!tokens.length) return null;
    let hundred = 0;
    const first = values.get(tokens[0]);
    if (first >= 100) {
      if (tokens[0]==='cien' && tokens.length>1 || tokens[0]==='ciento' && tokens.length===1) return null;
      hundred = first; tokens=tokens.slice(1);
      if (!tokens.length) return hundred;
    }
    const tens = values.get(tokens[0]);
    if (tens === undefined || tens >= 100) return null;
    if (tokens.length===1) return hundred+tens;
    const unit=values.get(tokens[2]);
    return tokens.length===3 && tens>=30 && tokens[1]==='y' && unit>0 && unit<10 ? hundred+tens+unit : null;
  }
  function integerWords(str) {
    let tokens=str.split(' '), total=0;
    for (const [re,scale] of [[/^millon(?:es)?$/,1000000],[/^mil$/,1000]]) {
      const idx=tokens.findIndex(t=>re.test(t));
      if (idx<0) continue;
      const count=idx===0 && scale===1000 ? 1 : underThousand(tokens.slice(0,idx));
      if (!count) return null;
      total+=count*scale; tokens=tokens.slice(idx+1);
    }
    const rest=tokens.length?underThousand(tokens):0;
    return rest===null ? null : total+rest;
  }
  function cents(str, unit, fraction) {
    let whole, decimal='';
    if (/^\d/.test(str)) {
      if (/^\d+\.\d{2}$/.test(str)) [whole,decimal]=str.split('.');
      else {
        if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(str)) return null;
        if (str.includes('.') && !unit && !str.includes(',')) return null;
        [whole,decimal='']=str.replace(/\./g,'').split(',');
      }
      whole=Number(whole);
    } else whole=integerWords(str);
    if (whole===null) return null;
    if (unit?.startsWith('centimo')) return !decimal && !fraction && whole>0 && whole<=10000000000 ? whole:null;
    let minor=Number(decimal.padEnd(2,'0'));
    if (fraction) {
      if (decimal) return null;
      minor=/^\d+$/.test(fraction)?Number(fraction):integerWords(fraction);
      if (minor===null || minor<0 || minor>99) return null;
    }
    const amount=whole*100+minor;
    return Number.isSafeInteger(amount) && amount>0 && amount<=10000000000 ? amount:null;
  }
  const weekdays='domingo lunes martes miercoles jueves viernes sabado'.split(' ');
  const months='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
  const iso=d=>d.toISOString().slice(0,10);
  function calendar(y,m,d) {
    const v=new Date(Date.UTC(y,m-1,d));
    return y>=1900 && y<=9999 && v.getUTCMonth()===m-1 && v.getUTCDate()===d ? iso(v):null;
  }
  function dates(text,today) {
    // UTC solo como calendario gregoriano: el día local ya viene en context.date.
    const base=new Date(today+'T12:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(+base) || today<'1900-01-01' || iso(base)!==today) return null;
    const regex=new RegExp('\\b(?:el )?(?:(hoy|ayer|anteayer|'+weekdays.join('|')+')(?: pasado)?|(?:pasado )('+weekdays.join('|')+')|(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?|(\\d{1,2}) de ('+months.join('|')+')(?: (?:de |del )?(\\d{4}))?)\\b','g');
    const matches=[...text.matchAll(regex)];
    if (matches.length>1) return null;
    if (!matches.length) return {date:today,explicit:false};
    const [raw,relative,past,day,month,year,wday,wmonth,wyear]=matches[0];
    let date;
    if (relative || past) {
      const r=relative||past, dayIndex=weekdays.indexOf(r);
      const back=dayIndex>=0 ? (base.getUTCDay()-dayIndex+7)%7||7 : {hoy:0,ayer:1,anteayer:2}[r];
      base.setUTCDate(base.getUTCDate()-back); date=iso(base);
    } else date=calendar(Number(year||wyear||today.slice(0,4)),Number(month||months.indexOf(wmonth)+1),Number(day||wday));
    if (!date || date>today || date<'1900-01-01') return null;
    const start=matches[0].index;
    return {date, start, end:start+raw.length, explicit:true};
  }
  const rules=[
    [/\b(mercadona|supermercado|alimentacion|comida|panaderia)\b/,'gasto','Alimentación','variable',true],
    [/\b(gasolina|combustible|transporte|autobus|metro)\b/,'gasto','Transporte','variable',true],
    [/\b(restaurante|cafe|cine|ocio)\b/,'gasto','Ocio','variable',false],
    [/\b(luz|electricidad|gas|agua|internet)\b/,'gasto','Suministros','fijo',true],
    [/\b(seguro|seguros)\b/,'gasto','Seguros','fijo',true],
    [/\b(ropa|zapatos|compras)\b/,'gasto','Compras','variable',false],
    [/\bnomina\b/,'ingreso','Nómina','',false],
    [/\bpension\b/,'ingreso','Pensión','',false]
  ];
  const expense=/\b(?:he (?:gastado|pagado|echado|comprado)|gaste|pague|compre|pago de)\b/g;
  const income=/\b(?:he (?:cobrado|recibido|ingresado)|cobre|recibi|ingreso de)\b/g;
  const hazards=[
    [/\b(no|nunca|ni|tampoco|sin pagar|pendiente|quizas|si|entre|aproximadamente|unos|unas|menos|negativo|tal vez|quiza|deuda|deben|debia|deberia|podria|pendientes)\b|[?¿]/,'incierto'],
    [/\b(transfer\w*|traspas\w*|devol\w*|devuel\w*|reembols\w*|reintegr\w*)\b/,'operacion'],
    [/\b(manana|proxim\w*|siguiente|futuro|luego|pagar(?:e|ia)\w*|gastar(?:e|ia)\w*|cobrar(?:e|ia)\w*|comprar(?:e|ia)\w*|aplazad\w*|presupuest\w*|debere|quiero|voy a|tengo que|debo|cada|mensualmente|semanalmente|previsto|prevision)\b/,'futuro'],
    [/[$£¥₹₽]|\b(dolar\w*|libra\w*|yuan\w*|yen\w*|peso\w*|franco\w*|usd|gbp|chf|jpy|btc|cad|aud)\b/,'moneda'],
    [/[<>;=]|[\u2212+-]\s*\d/,'formato']
  ];
  function interpret(input,context={}) {
    const candidate={type:null,date:null,concept:null,amount:null,cat:null,nature:null,essential:null};
    const issues=[], suggestions={};
    const result={candidate,issues,suggestions};
    const block=(field,code)=>{issues.push({field,code,severity:'block'});return result};
    if (typeof input!=='string' || input.length>500 || /[\p{Cc}\p{Cf}]/u.test(input)) return block('text','formato');
    let visible=input.normalize('NFKC').normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[.!]$/,'').trim();
    if (!visible || visible.length>500) return block('text','formato');
    let folded=fold(visible);
    // Las posiciones son seguras incluso con letras cuya minúscula ocupa más de una unidad.
    if (folded.length!==visible.length) return block('text','formato');
    if (/\bcon\s+[+−-]\s*\d/.test(folded) || (folded.match(/\bcon\b/g)||[]).length>1)
      return block('amount','fraccion');
    for (const [pattern,code] of hazards) if(pattern.test(folded)) return block('text',code);
    const d=dates(folded,context.date);
    if (!d) return block('date','fecha');
    candidate.date=d.date;
    if (d.explicit) {
      visible=(visible.slice(0,d.start)+' '+visible.slice(d.end)).trim().replace(/^,\s*|\s*,\s*$/g,'').trim();
      folded=fold(visible); visible=visible.replace(/\s+/gu,' ');
    }
    if (/[/]|\b(?:semana|mes pasado|anoche|pasad[oa]|dia|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(folded)) return block('date','fecha');
    const matches=[...folded.matchAll(moneyPattern)].filter(m=>!(/^(un|una)$/.test(m[1]) && !m[2] && !m[3]));
    if (matches.length!==1) return block('amount',matches.length?'multiple':'ausente');
    const m=matches[0];
    if(m.index && /[.,\p{L}\d]/u.test(folded[m.index-1]) ||
       /[\p{L}\d]/u.test(folded[m.index+m[0].length]||'')) return block('amount','importe');
    if (m[3] && !m[4] && !m[0].includes(' con ')) return block('amount','multiple');
    if (m[3]) {
      const minor=/^\d+$/.test(m[3]) ? Number(m[3]) : integerWords(m[3]);
      if (minor===null || minor>99 || /[.,]/.test(m[3]) || /^\d{3,}$/.test(m[3]) ||
          (/[.,]/.test(m[1]) && !/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(m[1])))
        return block('amount','fraccion');
      if (!m[4] && minor<10 && !/^0\d$/.test(m[3])) return block('amount','ambigua');
    }
    candidate.amount=cents(m[1],m[2],m[3]);
    if (candidate.amount===null) return block('amount','importe');
    const before=visible.slice(0,m.index).trim(), after=visible.slice(m.index+m[0].length).trim();
    const verbs=[...folded.matchAll(expense),...folded.matchAll(income)];
    if(verbs.length>1) return block('text','multiple');
    let prefix=before.replace(/[, ]+$/,'');
    if(verbs.length) {
      const v=verbs[0];
      if(v.index!==0 || v[0].length>before.length) return block('text','incierto');
      candidate.type=new RegExp(income.source).test(v[0])?'ingreso':'gasto';
      prefix=before.slice(v[0].length).trim();
    }
    prefix=prefix.replace(/\s+(?:por|de)$/i,'').trim();
    if (!verbs.length && prefix && !/\s+por$/i.test(before) && !/^[\p{L} ]+$/u.test(before)) return block('text','incierto');
    if (prefix && after) return block('text','incierto');
    if (after && !/^(?:en|de|del|por|para)\s+/i.test(after) &&
        (before || !/^[\p{L} ]+$/u.test(after))) return block('text','incierto');
    let concept=(prefix||after).replace(/^(?:en|de|del|por|para)\s+/i,'').replace(/^(?:una?|el|la)\s+/i,'').trim();
    if (/\d|\b(?:euros?|eur|centimos?|y|o|con|pagar|cobrar|gastar|comprar)\b/.test(fold(concept))) return block('text','incierto');
    if (concept.length<=100 && concept) candidate.concept=concept[0].toLocaleUpperCase('es')+concept.slice(1);
    if (!candidate.concept) return block('concept','concepto');
    const normalized=key(candidate.concept);
    const hits=rules.filter(([regex])=>regex.test(fold(normalized)));
    const rule=hits.length===1?hits[0]:null;
    if (!candidate.type && rule) candidate.type=rule[1];
    const learned=(context.associations||[]).find(a=>a.type===candidate.type && a.key===normalized);
    if (learned && context.cats?.[learned.type]?.includes(learned.cat)) {
      Object.assign(candidate,{cat:learned.cat,nature:learned.nature,essential:learned.essential});
      suggestions.classification='asociacion';
    } else if (rule && rule[1]===candidate.type) {
      const [,type,cat,nature,essential]=rule;
      const preferred=/\brestaurante\b/.test(normalized) && context.cats?.[type]?.includes('Restauración')?'Restauración':cat;
      if (context.cats?.[type]?.includes(preferred)) candidate.cat=preferred;
      Object.assign(candidate,{nature,essential});
      suggestions.classification='regla';
    }
    if(candidate.type==='ingreso') Object.assign(candidate,{nature:'',essential:false});
    suggestions.date=d.explicit?'interpretada':'hoy';
    for (const [field,value] of Object.entries(candidate)) {
      if(value===null) issues.push({field,code:'seleccionar',severity:'block'});
    }
    return result;
  }
  return {interpret,key};
})();
if (typeof module!=='undefined' && module.exports) module.exports=Interpreter;
