const crypto = require('crypto');

// Baraja la lista (Fisher-Yates con aleatoriedad criptográfica) y hace que
// cada persona regale a la siguiente, cerrando el círculo. Así:
//  - nadie se regala a sí mismo,
//  - cada persona da exactamente un regalo y recibe exactamente uno.
function makeAssignments(ids) {
  if (ids.length < 3) throw new Error('Hacen falta al menos 3 participantes.');
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const assignments = {};
  for (let i = 0; i < order.length; i++) {
    assignments[order[i]] = order[(i + 1) % order.length];
  }
  return assignments;
}

module.exports = { makeAssignments };
