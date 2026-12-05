// Lance le serveur de test (base temporaire) : node run-server.js <dossier> <port>
const path = require('path'), os = require('os');
const dir = process.argv[2], port = +process.argv[3];
process.env.DB_PATH = path.join(os.tmpdir(), 'eticket-e2e-' + port + '.sqlite');
// Repart d'une base vide : supprime la base principale ET ses fichiers voisins (admin, personnel, contrôle, journal).
{ const fs = require('fs'); const base = path.basename(process.env.DB_PATH, '.sqlite');
  for (const f of fs.readdirSync(os.tmpdir())) if (f === base + '.sqlite' || f.startsWith(base + '.') || f.startsWith(base + '-')) fs.rmSync(path.join(os.tmpdir(), f), { recursive: true, force: true }); }
process.env.ADMIN_KEY = 'cle-test-123'; process.env.BASE_URL = 'http://127.0.0.1:' + port; process.env.PROVIDER_MOOV = process.env.PROVIDER_MOOV || 'off';   // Moov en ligne non configuré : affiché « bientôt disponible » process.env.PORT = String(port);
const { server } = require(path.join(dir, 'server.js'));
const store = require(path.join(dir, 'db.js'));
server.listen(port, '127.0.0.1', () => {
  const future = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 16);
  const id = store.createEvent({ type: 'Football', titre: 'Mali – Test', adv: 'Test e2e', date: future, lieu: 'Stade du 26 Mars', grad: '', tribunes: [
    { nom: "Tribune d'honneur", prix: 10000, rangees: 2, par_rangee: 5 }, { nom: 'Pelouse', prix: 1000, stock: 40 }] });
  console.log('READY ' + port + ' event=' + id);
});
