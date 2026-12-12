// Applies db/schema.sql and seeds canonical content. The server also does
// this automatically on boot; this script is for manual runs.
const { initStore } = require('../server/index');
initStore().then(() => { console.log('migrate + seed OK'); process.exit(0); })
  .catch((e) => { console.error(e); process.exit(1); });
