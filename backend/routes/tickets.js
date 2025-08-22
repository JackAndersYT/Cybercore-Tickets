const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const authMiddleware = require('../middleware/authMiddleware');
const { poolPromise, sql } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { runCloseTickets } = require('../jobs/closeTicketsJob');

// Crear ticket
router.post('/register', authMiddleware, async (req, res) => {
    const { titulo, descripcion, asignado_area } = req.body;
    try {
        const newTicket = new Ticket(titulo, descripcion, req.user.id, asignado_area);
        await Ticket.create(newTicket);
        res.json({ msg: 'Ticket registrado correctamente' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});

// Listar tickets según rol/área
router.get('/', authMiddleware, async (req, res) => {
  try {
    const pool = await poolPromise;

    const isPersonalOp = req.user.rol === 'Personal Operativo';
    const isStandard = req.user.rol === 'Estándar';
    const isSupportOrAccount = (req.user.area === 'Soporte' || req.user.area === 'Contabilidad');

    let query = 'SELECT * FROM Tickets';
    const request = pool.request();

    if (isPersonalOp) {
      query += ' WHERE creador_id = @uid';
      request.input('uid', sql.Int, req.user.id);
    } else if (isStandard && isSupportOrAccount) {
      query += ' WHERE asignado_area = @area';
      request.input('area', sql.NVarChar, req.user.area);
    } else if (!(req.user.rol === 'Administrador' || isSupportOrAccount)) {
      // No autorizado a ver tickets
      return ok(res, [], 'Sin permisos para listar tickets');
    }

    const result = await request.query(query);
    return ok(res, result.recordset, 'Tickets listados');
  } catch (err) {
    console.error(err);
    return fail(res, 'Error en el servidor', 500, 'SERVER_ERROR');
  }
});

// Obtener ticket por ID
router.get('/:id', authMiddleware, async (req, res) => {
    const { id } = req.params;
    try {
        const pool = await poolPromise;
        const result = await pool.request()
            .input('id', sql.Int, id)
            .query('SELECT * FROM Tickets WHERE id = @id');

        if (result.recordset.length === 0) return res.status(404).json({ msg: 'Ticket no encontrado' });

        const ticket = result.recordset[0];

        // Validar permisos
        if (req.user.rol === 'Personal Operativo' && ticket.creador_id !== req.user.id) {
            return res.status(403).json({ msg: 'No tienes permiso para ver este ticket' });
        }

        res.json(ticket);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});

router.put('/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { titulo, descripcion } = req.body;

  if (!titulo || !descripcion) {
    return fail(res, 'titulo y descripcion son requeridos', 400, 'VALIDATION_ERROR');
  }

  try {
    const pool = await poolPromise;

    // 1) Traer ticket actual
    const ticketRes = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT id, titulo, descripcion, creador_id, asignado_area, estado FROM Tickets WHERE id = @id');

    if (ticketRes.recordset.length === 0) return fail(res, 'Ticket no encontrado', 404, 'NOT_FOUND');

    const t = ticketRes.recordset[0];
    const editable = (t.estado === 'Abierto' || t.estado === 'En Revisión');

    if (!editable) return fail(res, 'El ticket no se puede editar en su estado actual', 403, 'INVALID_STATE');

    // 2) Autorización
    const isAdmin = req.user.rol === 'Administrador';
    const isCreator = t.creador_id === req.user.id;
    const isAssignedArea = (req.user.area === t.asignado_area) && (req.user.area === 'Soporte' || req.user.area === 'Contabilidad');

    if (!(isAdmin || isCreator || isAssignedArea)) {
      return fail(res, 'No tienes permiso para editar este ticket', 403, 'FORBIDDEN');
    }

    // 3) Actualizar
    await pool.request()
      .input('id', sql.Int, id)
      .input('titulo', sql.NVarChar, titulo)
      .input('descripcion', sql.NVarChar, descripcion)
      .query(`UPDATE Tickets 
              SET titulo = @titulo, descripcion = @descripcion 
              WHERE id = @id`);

    return ok(res, null, 'Ticket actualizado correctamente');
  } catch (err) {
    console.error(err);
    return fail(res, 'Error en el servidor', 500, 'SERVER_ERROR');
  }
});

module.exports = router;

const ALLOWED_TRANSITIONS = {
  'Abierto': ['En Revisión'],
  'En Revisión': ['Resuelto'],
  'Resuelto': [], // Se cierra con job automático
  'Cerrado': []
};

router.put('/:id/estado', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { estado } = req.body;

  if (!estado) return fail(res, 'estado es requerido', 400, 'VALIDATION_ERROR');

  try {
    const pool = await poolPromise;

    const tRes = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT id, estado, asignado_area FROM Tickets WHERE id = @id');

    if (tRes.recordset.length === 0) return fail(res, 'Ticket no encontrado', 404, 'NOT_FOUND');

    const t = tRes.recordset[0];
    const isAdmin = req.user.rol === 'Administrador';
    const isSupportOrAccount = (req.user.area === 'Soporte' || req.user.area === 'Contabilidad');

    if (!(isAdmin || isSupportOrAccount)) {
      return fail(res, 'Solo Soporte/Contabilidad/Admin pueden cambiar estado', 403, 'FORBIDDEN');
    }

    // Validar transición
    const allowedNext = ALLOWED_TRANSITIONS[t.estado] || [];
    if (!allowedNext.includes(estado)) {
      return fail(res, `Transición inválida: ${t.estado} → ${estado}`, 400, 'INVALID_TRANSITION');
    }

    await pool.request()
      .input('id', sql.Int, id)
      .input('estado', sql.NVarChar, estado)
      .query('UPDATE Tickets SET estado = @estado WHERE id = @id');

    return ok(res, null, `Estado actualizado a "${estado}"`);
  } catch (err) {
    console.error(err);
    return fail(res, 'Error en el servidor', 500, 'SERVER_ERROR');
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;

  try {
    const pool = await poolPromise;

    const tRes = await pool.request()
      .input('id', sql.Int, id)
      .query('SELECT id, creador_id, asignado_area, estado FROM Tickets WHERE id = @id');

    if (tRes.recordset.length === 0) return fail(res, 'Ticket no encontrado', 404, 'NOT_FOUND');

    const t = tRes.recordset[0];
    const deletable = (t.estado === 'Abierto' || t.estado === 'En Revisión');

    if (!deletable) return fail(res, 'El ticket no se puede eliminar en su estado actual', 403, 'INVALID_STATE');

    const isAdmin = req.user.rol === 'Administrador';
    const isCreator = t.creador_id === req.user.id;
    const isAssignedArea = (req.user.area === t.asignado_area) && (req.user.area === 'Soporte' || req.user.area === 'Contabilidad');

    if (!(isAdmin || isCreator || isAssignedArea)) {
      return fail(res, 'No tienes permiso para eliminar este ticket', 403, 'FORBIDDEN');
    }

    await pool.request()
      .input('id', sql.Int, id)
      .query('DELETE FROM Tickets WHERE id = @id');

    return ok(res, null, 'Ticket eliminado correctamente');
  } catch (err) {
    console.error(err);
    return fail(res, 'Error en el servidor', 500, 'SERVER_ERROR');
  }
});

router.post('/cerrar-automaticos', authMiddleware, async (req, res) => {
  if (req.user.rol !== 'Administrador') {
    return fail(res, 'Solo Admin puede ejecutar el cierre automático manual', 403, 'FORBIDDEN');
  }
  try {
    await runCloseTickets();
    return ok(res, null, 'Cierre automático ejecutado');
  } catch (err) {
    console.error(err);
    return fail(res, 'Error ejecutando cierre automático', 500, 'SERVER_ERROR');
  }
});

