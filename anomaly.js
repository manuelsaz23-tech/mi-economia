'use strict';
// Las fechas de Store son días civiles ISO y los importes, céntimos enteros positivos.
const Anomaly = (() => {
  const conceptKey = typeof module !== 'undefined' && module.exports
    ? require('./interpreter.js').key : Interpreter.key;
  function evaluate(candidate, movements) {
    const amounts = [];
    const key = conceptKey(candidate.concept || '');
    const end = Date.parse(candidate.date + 'T00:00:00Z');
    if (key && Number.isFinite(end) && ['ingreso','gasto'].includes(candidate.type)
        && Number.isSafeInteger(candidate.amount) && candidate.amount > 0) {
      const first = new Date(end - 179 * 86400000).toISOString().slice(0,10);
      // Solo memoria de esta evaluación. Reutiliza normalización de conceptos repetidos.
      const keys = new Map();
      for (const m of movements) {
        if (m.id === candidate.id || !Number.isSafeInteger(m.id) || m.id < 1 ||
            m.type !== candidate.type || m.date < first || m.date > candidate.date ||
            !Number.isSafeInteger(m.amount) || m.amount < 1 || m.amount > 10000000000) continue;
        if (!keys.has(m.concept)) keys.set(m.concept,conceptKey(m.concept));
        if (keys.get(m.concept) === key) amounts.push(m.amount);
      }
    }
    const count = amounts.length;
    if (count < 5) return {status:'insufficient', count, medianCents:null, reason:'menos_de_cinco'};
    amounts.sort((a,b) => a-b);
    const mid = Math.floor(count / 2);
    const twiceMedian = amounts[mid] + amounts[Math.floor((count-1)/2)];
    const twiceAmount = 2*candidate.amount;
    const warning = twiceAmount >= 3*twiceMedian && twiceAmount-twiceMedian >= 20000;
    return {status:warning?'warning':'normal', count, medianCents:twiceMedian/2,
      reason:warning?'exceso_sobre_mediana':'sin_exceso_segun_regla'};
  }
  return {evaluate};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Anomaly;
