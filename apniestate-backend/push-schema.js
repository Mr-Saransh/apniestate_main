const fs = require('fs');
const { Client } = require('pg');

async function pushSchema() {
  const sql = fs.readFileSync('schema.sql', 'utf-8');
  const client = new Client(require("./scripts/database-config.cjs")());

  try {
    await client.connect();
    console.log('Connected. Pushing schema...');
    await client.query(sql);
    console.log('Schema pushed successfully!');
  } catch (e) {
    console.error('Error pushing schema:', e);
  } finally {
    await client.end();
  }
}

pushSchema();
