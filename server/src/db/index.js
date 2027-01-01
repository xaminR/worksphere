const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config/env');

let mysqlPool = null;
let sqliteDb = null;

function initSqlite() {
  if (sqliteDb) return sqliteDb;
  const { DatabaseSync } = require('node:sqlite');
  const dbDir = path.dirname(config.db.sqlitePath);
  if (config.db.sqlitePath !== ':memory:' && !fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  sqliteDb = new DatabaseSync(config.db.sqlitePath);
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sqlite.sql'), 'utf8');
  sqliteDb.exec(schema);
  return sqliteDb;
}

function getMysqlPool() {
  if (mysqlPool) return mysqlPool;
  mysqlPool = mysql.createPool({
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
  return mysqlPool;
}

async function query(sql, params = []) {
  if (config.db.dialect === 'mysql') {
    const [rows] = await getMysqlPool().execute(sql, params);
    return rows;
  }
  const db = initSqlite();
  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function execute(sql, params = []) {
  if (config.db.dialect === 'mysql') {
    const [result] = await getMysqlPool().execute(sql, params);
    return {
      insertId: result.insertId,
      affectedRows: result.affectedRows,
    };
  }
  const db = initSqlite();
  const stmt = db.prepare(sql);
  const res = stmt.run(...params);
  return {
    insertId: Number(res.lastInsertRowid || 0),
    affectedRows: Number(res.changes || 0),
  };
}

async function transaction(fn) {
  if (config.db.dialect === 'mysql') {
    const conn = await getMysqlPool().getConnection();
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

  const db = initSqlite();
  db.exec('BEGIN TRANSACTION');
  try {
    const tx = {
      query: async (sql, params = []) => db.prepare(sql).all(...params),
      queryOne: async (sql, params = []) => db.prepare(sql).all(...params)[0] || null,
      execute: async (sql, params = []) => {
        const res = db.prepare(sql).run(...params);
        return {
          insertId: Number(res.lastInsertRowid || 0),
          affectedRows: Number(res.changes || 0),
        };
      },
    };
    const result = await fn(tx);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function close() {
  if (mysqlPool) {
    await mysqlPool.end();
    mysqlPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

module.exports = {
  query,
  queryOne,
  execute,
  transaction,
  close,
  dialect: () => config.db.dialect,
};
