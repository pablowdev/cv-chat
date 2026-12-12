'use strict';

// Where the chat's tables live: SQLite, in the data folder's database file.

function fromEnv() {
  const { DB_PATH } = require('../paths');
  const { SqliteDatabase } = require('./sqlite');
  return new SqliteDatabase(DB_PATH);
}

module.exports = { fromEnv };
