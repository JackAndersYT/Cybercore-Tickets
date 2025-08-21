const { poolPromise, sql } = require('../config/db');

class Usuario {
    constructor(nombre_completo, usuario, password, rol, area) {
        this.nombre_completo = nombre_completo;
        this.usuario = usuario;
        this.password = password;
        this.rol = rol;
        this.area = area;
    }

    static async findByUsername(usuario) {
        const pool = await poolPromise;
        const result = await pool.request()
            .input('usuario', sql.NVarChar, usuario)
            .query('SELECT * FROM Usuarios WHERE usuario = @usuario');
        return result.recordset[0];
    }

    static async create(user) {
        const pool = await poolPromise;
        const result = await pool.request()
            .input('nombre_completo', sql.NVarChar, user.nombre_completo)
            .input('usuario', sql.NVarChar, user.usuario)
            .input('password', sql.NVarChar, user.password)
            .input('rol', sql.NVarChar, user.rol)
            .input('area', sql.NVarChar, user.area)
            .query(`INSERT INTO Usuarios (nombre_completo, usuario, password, rol, area) 
                    VALUES (@nombre_completo, @usuario, @password, @rol, @area)`);
        return result;
    }
}

module.exports = Usuario;
