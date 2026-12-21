const { Client } = require('pg');

const client = new Client(require("./scripts/database-config.cjs")());

client.connect()
  .then(() => {
    console.log('Connected to PostgreSQL successfully!');
    return client.query('SELECT NOW()');
  })
  .then(res => {
    console.log('Current time from DB:', res.rows[0]);
    client.end();
  })
  .catch(err => {
    console.error('Connection error:', err);
    client.end();
  });
