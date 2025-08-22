function ok(res, data = null, msg = 'OK', status = 200) {
  return res.status(status).json({ success: true, msg, data });
}

function fail(res, msg = 'Error', status = 400, code = 'ERROR') {
  return res.status(status).json({ success: false, msg, code });
}

module.exports = { ok, fail };
