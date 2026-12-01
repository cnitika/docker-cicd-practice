const http = require('http');
const { Pool } = require('pg');

function createPool(env = process.env) {
  return new Pool({
    host: env.DB_HOST,
    port: env.DB_PORT || 5432,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
  });
}

function createHandler(pool) {
  return async (req, res) => {
    try {
      await pool.query('INSERT INTO visits DEFAULT VALUES');
      const r = await pool.query('SELECT count(*) FROM visits');
      res.end(`Visits (v2): ${r.rows[0].count}\n`);
    } catch (e) {
      res.statusCode = 500;
      res.end(e.message + '\n');
    }
  };
}

function start(pool = createPool(), port = 3000) {
  pool
    .query('CREATE TABLE IF NOT EXISTS visits (id SERIAL PRIMARY KEY, at TIMESTAMPTZ DEFAULT now())')
    .catch(console.error);
  return http.createServer(createHandler(pool)).listen(port);
}

module.exports = { createPool, createHandler, start };

if (require.main === module) start();
