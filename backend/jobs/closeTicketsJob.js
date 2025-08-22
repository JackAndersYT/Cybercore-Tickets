const cron = require('node-cron');
const { poolPromise } = require('../config/db');

async function runCloseTickets() {
  const pool = await poolPromise;
  // Ejecuta el procedimiento almacenado creado en el Paso 5
  await pool.request().query('EXEC sp_CerrarTickets');
  console.log('[JOB] sp_CerrarTickets ejecutado');
}

// Programación diaria 02:00 AM (zona horaria Lima)
function scheduleCloseTicketsJob() {
  cron.schedule('0 2 * * *', async () => {
    try {
      await runCloseTickets();
    } catch (err) {
      console.error('[JOB ERROR] sp_CerrarTickets:', err);
    }
  }, { timezone: 'America/Lima' });

  console.log('Job de cierre automático programado (02:00 America/Lima)');
}

module.exports = { scheduleCloseTicketsJob, runCloseTickets };
