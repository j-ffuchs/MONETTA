import { Sequelize, QueryTypes } from 'sequelize';

export function database(name = process.env.PGDATABASE) {
  return new Sequelize(name, process.env.PGUSER, process.env.PGPASSWORD, {
    dialect: 'postgres', host: process.env.PGHOST, port: Number(process.env.PGPORT),
    logging: false, timezone: '+00:00'
  });
}

export function repository(db, transaction) {
  return (sql, bind = []) => db.query(sql, { bind, transaction, type: QueryTypes.SELECT });
}
