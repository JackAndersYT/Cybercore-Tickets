const express = require('express');
const router = express.Router();
const Usuario = require('../models/Usuario');
const bcrypt = require('bcryptjs');
const authMiddleware = require('../middleware/authMiddleware');

// Registro de usuarios – solo accesible por Admin o Soporte
router.post('/register', authMiddleware, async (req, res) => {
    const { nombre_completo, usuario, password, rol, area } = req.body;

    // Solo Admin o Soporte pueden registrar
    if (req.user.rol !== 'Administrador' && req.user.rol !== 'Soporte') {
        return res.status(403).json({ msg: 'No tienes permisos para registrar usuarios' });
    }

    try {
        const existingUser = await Usuario.findByUsername(usuario);
        if (existingUser) return res.status(400).json({ msg: 'Usuario ya existe' });

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const newUser = new Usuario(nombre_completo, usuario, hashedPassword, rol, area);
        await Usuario.create(newUser);

        res.json({ msg: 'Usuario registrado correctamente' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});

router.get('/', authMiddleware, async (req, res) => {
    if (req.user.rol !== 'Administrador' && req.user.rol !== 'Soporte') {
        return res.status(403).json({ msg: 'No tienes permisos' });
    }

    try {
        const pool = await require('../config/db').poolPromise;
        const result = await pool.request().query('SELECT id, nombre_completo, usuario, rol, area FROM Usuarios');
        res.json(result.recordset);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});

router.get('/:id', authMiddleware, async (req, res) => {
    const { id } = req.params;
    try {
        const pool = await require('../config/db').poolPromise;
        const result = await pool.request()
            .input('id', require('mssql').Int, id)
            .query('SELECT id, nombre_completo, usuario, rol, area FROM Usuarios WHERE id = @id');

        if (result.recordset.length === 0) return res.status(404).json({ msg: 'Usuario no encontrado' });

        res.json(result.recordset[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});

router.put('/:id', authMiddleware, async (req, res) => {
    const { id } = req.params;
    const { nombre_completo, rol, area } = req.body;

    if (req.user.rol !== 'Administrador' && req.user.rol !== 'Soporte') {
        return res.status(403).json({ msg: 'No tienes permisos' });
    }

    try {
        const pool = await require('../config/db').poolPromise;
        await pool.request()
            .input('id', require('mssql').Int, id)
            .input('nombre_completo', require('mssql').NVarChar, nombre_completo)
            .input('rol', require('mssql').NVarChar, rol)
            .input('area', require('mssql').NVarChar, area)
            .query(`UPDATE Usuarios
                    SET nombre_completo = @nombre_completo,
                        rol = @rol,
                        area = @area
                    WHERE id = @id`);
        res.json({ msg: 'Usuario actualizado correctamente' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Error en el servidor' });
    }
});


module.exports = router;
