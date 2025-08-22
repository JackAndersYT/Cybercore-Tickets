const { poolPromise, sql } = require('../config/db');

class Ticket {
    constructor(titulo, descripcion, creador_id, asignado_area, estado = 'Abierto') {
        this.titulo = titulo;
        this.descripcion = descripcion;
        this.creador_id = creador_id;
        this.asignado_area = asignado_area;
        this.estado = estado;
    }

    static async create(ticket) {
        const pool = await poolPromise;
        const result = await pool.request()
            .input('titulo', sql.NVarChar, ticket.titulo)
            .input('descripcion', sql.NVarChar, ticket.descripcion)
            .input('creador_id', sql.Int, ticket.creador_id)
            .input('asignado_area', sql.NVarChar, ticket.asignado_area)
            .input('estado', sql.NVarChar, ticket.estado)
            .query(`INSERT INTO Tickets (titulo, descripcion, creador_id, asignado_area, estado)
                    VALUES (@titulo, @descripcion, @creador_id, @asignado_area, @estado)`);
        return result;
    }
}

module.exports = Ticket;
