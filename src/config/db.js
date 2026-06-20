const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'gestionEloDev',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // renvoie les colonnes DATE/DATETIME en "YYYY-MM-DD" plutôt qu'en objets Date avec fuseau
});

module.exports = pool;