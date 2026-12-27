const fs=require('fs'),path=require('path'),Database=require('better-sqlite3');
function openDb(file=path.join(__dirname,'../../data/droponce.db')){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const db=new Database(file);
  db.pragma('journal_mode=WAL');db.pragma('foreign_keys=ON');db.pragma('secure_delete=ON');
  db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
  return db;
}
module.exports={openDb};
if(require.main===module){openDb().close();console.log('Database ready');}
