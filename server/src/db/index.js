const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config/env');

let pool = null;

function getPool() {
  if (pool) return pool;
  pool = mysql.createPool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database,
    waitForConnections: true,
    connectionLimit: 10,
    decimalNumbers: true,
    multipleStatements: true,
  });
  return pool;
}

/**
 * Automatically creates the XAMPP MySQL database and tables if they don't exist yet.
 */
async function initDatabase() {
  const conn = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    multipleStatements: true,
  });

  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.query(`USE \`${config.db.database}\``);

  const [tables] = await conn.query("SHOW TABLES LIKE 'roles'");
  if (tables.length === 0) {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.mysql.sql'), 'utf8');
    await conn.query(schema);
    console.log('MySQL schema initialized in database:', config.db.database);
  }
  await conn.end();
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function execute(sql, params = []) {
  const [result] = await getPool().execute(sql, params);
  return {
    insertId: result.insertId,
    affectedRows: result.affectedRows,
  };
}

async function transaction(fn) {
  const conn = await getPool().getConnection();
  await conn.beginTransaction();
  try {
    const tx = {
      query: async (sql, params = []) => {
        const [rows] = await conn.execute(sql, params);
        return rows;
      },
      queryOne: async (sql, params = []) => {
        const [rows] = await conn.execute(sql, params);
        return rows[0] || null;
      },
      execute: async (sql, params = []) => {
        const [result] = await conn.execute(sql, params);
        return { insertId: result.insertId, affectedRows: result.affectedRows };
      },
    };
    const result = await fn(tx);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function close() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  initDatabase,
  query,
  queryOne,
  execute,
  transaction,
  close,
};
