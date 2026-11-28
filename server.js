const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// 1. Servir archivos estáticos (HTML, CSS, JS, Imágenes)
app.use(express.static(__dirname));

// 2. Conexión a la base de datos SQLite
const db = new sqlite3.Database('./agroscan.db', (err) => {
    if (err) console.error('Error al conectar con SQLite:', err.message);
    else console.log('Conectado exitosamente a agroscan.db');
});

// 3. Crear tablas necesarias si no existen
db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS lecturas_sensores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            humedad REAL NOT NULL,
            temperatura REAL NOT NULL,
            fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS control_riego (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            agua_litros REAL NOT NULL,
            fecha_riego DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

// 4. Endpoint para Validación de Inicio de Sesión
app.post('/api/login', (req, res) => {
    const { nombre, password } = req.body;
    const sql = 'SELECT * FROM iniciodesesion WHERE nombre = ? AND password = ?';

    db.get(sql, [nombre, password], (err, row) => {
        if (err) {
            return res.status(500).json({ success: false, message: 'Error en la base de datos' });
        }
        if (row) {
            res.json({ success: true, message: 'Inicio de sesión exitoso', usuario: row.nombre });
        } else {
            res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos' });
        }
    });
});

// 5. Endpoint del Dashboard
// 5. Endpoint del Dashboard con Estadísticas Reales y Comparativa
app.get('/api/dashboard', (req, res) => {
    const periodo = req.query.periodo || 'semana';

    let limite = 7;
    let rangoTiempo = '-7 days';
    let rangoAnterior = '-14 days';

    if (periodo === 'mes') {
        limite = 30;
        rangoTiempo = '-1 month';
        rangoAnterior = '-2 months';
    } else if (periodo === 'ano') {
        limite = 365;
        rangoTiempo = '-1 year';
        rangoAnterior = '-2 years';
    }

    // 1. Promedio del período actual
    const sqlActual = `
        SELECT humedad AS humedadProm, 
            temperatura AS tempProm,
            nivel_agua AS nivelAguaProm 
        FROM lecturas_sensores 
        ORDER BY id DESC LIMIT 1
    `;

 // 2. Promedio del período anterior (Ajustado para evitar ceros si no hay datos viejos)
    const sqlAnterior = `
        SELECT COALESCE(AVG(humedad), (SELECT AVG(humedad) FROM lecturas_sensores)) AS humedadProm 
        FROM lecturas_sensores 
        WHERE fecha_registro >= datetime('now', '${rangoAnterior}') 
          AND fecha_registro < datetime('now', '${rangoTiempo}')
    `;

    // 3. Promedio global de todo el año (para el Estado Anual)
    const sqlAnual = `
        SELECT AVG(humedad) AS humedadProm, AVG(temperatura) AS tempProm 
        FROM lecturas_sensores 
        WHERE fecha_registro >= datetime('now', '-1 year')
    `;

    const sqlRiego = `
        SELECT COUNT(*) AS totalRiegos, COALESCE(SUM(agua_litros), 0) AS aguaTotal 
        FROM control_riego 
        WHERE fecha_riego >= datetime('now', '${rangoTiempo}')
    `;

    const sqlGrafica = `
        SELECT humedad 
        FROM lecturas_sensores 
        WHERE fecha_registro >= datetime('now', '${rangoTiempo}')
        ORDER BY id DESC 
        LIMIT ?
    `;

    //4. Última lectura en tiempo real (para el nivel de agua exacto)
    const sqlUltimo = `
        SELECT nivel_agua
        FROM lecturas_sensores
        ORDER BY id DESC
        LIMIT 1
    `;

    db.get(sqlActual, [], (err, resActual) => {
    if (err) return res.status(500).send(err.message);

        db.get(sqlAnterior, [], (err, resAnterior) => {
            if (err) return res.status(500).send(err.message);

            db.get(sqlAnual, [], (err, resAnual) => {
                if (err) return res.status(500).send(err.message);

                db.get(sqlRiego, [], (err, resRiego) => {
                    if (err) return res.status(500).send(err.message);

                    db.get(sqlUltimo, [], (err, resUltimo) => {
                        if (err) return res.status(500).send(err.message);

                        db.all(sqlGrafica, [limite], (err, resGrafica) => {
                            if (err) return res.status(500).send(err.message);

                            // Cálculos actuales
                            const hum = Math.round(resActual?.humedadProm || 0);
                            const temp = parseFloat(resActual?.tempProm || 0);
                            const nivelAgua = Math.round(resUltimo?.nivel_agua || 0);
                            const totalRiegos = resRiego?.totalRiegos || 0;
                            const aguaTotal = Math.round(resRiego?.aguaTotal || 0);

                            // Cálculo real del Estado Anual
                            const humAnual = Math.round(resAnual?.humedadProm || 70);
                            const tempAnual = parseFloat(resAnual?.tempAnual || 24);
                            let pHumAnual = 100 - Math.abs(humAnual - 70) * 1.5;
                            let pTempAnual = 100 - Math.abs(tempAnual - 24) * 2.5;
                            let condicionesAnuales = Math.round((Math.max(0, pHumAnual) + Math.max(0, pTempAnual)) / 2);
                            if (condicionesAnuales > 100) condicionesAnuales = 100;

                            // Variación respecto al período anterior
                            const humAnterior = resAnterior?.humedadProm || hum;
                            let diferenciaPorcentaje = 0;
                            if (humAnterior > 0) {
                                diferenciaPorcentaje = (((hum - humAnterior) / humAnterior) * 100).toFixed(1);
                            }
                            const textoVariacion = diferenciaPorcentaje >= 0
                                ? `+${diferenciaPorcentaje}% respecto al periodo anterior`
                                : `${diferenciaPorcentaje}% respecto al periodo anterior`;

                            // Condiciones óptimas del período actual
                            let puntuacionHum = 100 - Math.abs(hum - 70) * 1.5;
                            let puntuacionTemp = 100 - Math.abs(temp - 24) * 2.5;
                            let condicionesOptimas = Math.round((Math.max(0, puntuacionHum) + Math.max(0, puntuacionTemp)) / 2);
                            if (condicionesOptimas > 100) condicionesOptimas = 100;

                            const riegoAutomatico = totalRiegos > 0 ? 94 : 0;
                            const valoresGrafica = (resGrafica || []).map(row => Math.round(row.humedad)).reverse();

                            res.json({
                                humedadPromedio: hum,
                                temperaturaPromedio: temp.toFixed(1),
                                nivelAgua: nivelAgua,
                                riegosRealizados: totalRiegos,
                                aguaUtilizada: aguaTotal,
                                condicionesOptimas: condicionesOptimas || 85,
                                condicionesAnuales: condicionesAnuales || 86,
                                mensajeVariacion: textoVariacion,
                                riegoAutomatico: riegoAutomatico,
                                graficaHumedad: valoresGrafica
                            });
                        });
                    });
                });
            });
        });    
    }); 
});

//6. Endpoint del monitoreo
app.get('/api/monitoreo', (req, res) => {
    const sql = `
        SELECT humedad, temperatura, nivel_agua
        FROM lecturas_sensores
        ORDER BY id DESC
        LIMIT 1
    `;
    db.get(sql, [], (err, fila) => {
        if (err) return res.status(500).send(err.message);
        res.json({
            humedad: Math.round(fila?.humedad || 0),
            temperatura: parseFloat(fila?.temperatura || 0).toFixed(1),
            nivelAgua: Math.round(fila?.nivel_agua || 0)
        });
    });
});
app.listen(3000, () => {
    console.log('Servidor corriendo en http://localhost:3000');
});