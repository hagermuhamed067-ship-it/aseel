// Turns a readable mock id ("u-salma", "qena-clay-water-jug") into a stable uuid, so the seeded data has the uuid keys of
// the ERD and the same id every time the database is created (the tests use it to find demo records).
const crypto = require('crypto');

function uid(mockId) {
  const h = crypto.createHash('sha1').update('aseel:' + mockId).digest('hex');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-' + ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16) + h.slice(17, 20) + '-' + h.slice(20, 32);
}

module.exports = { uid };
