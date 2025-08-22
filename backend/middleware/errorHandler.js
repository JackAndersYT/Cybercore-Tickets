const { fail } = require('../utils/response');

function errorHandler(err, req, res, next) {
  console.error('[ERROR]', err);
  const status = err.status || 500;
  return fail(res, err.message || 'Error en el servidor', status, err.code || 'SERVER_ERROR');
}

module.exports = errorHandler;
