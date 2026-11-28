AgroScan

AgroScan es una aplicación web para monitorear cultivos. Muestra en pantalla los datos de temperatura, humedad y nivel de agua que mandan los sensores, y se van actualizando solos sin tener que recargar la página.
Es un proyecto que hice para la escuela en la FIME de la UANL. Me encargué de las pantallas de monitoreo de sensores y del perfil de usuario, de conectar todo con el servidor y de armar las tablas de la base de datos.

Tecnologías

HTML, CSS y JavaScript para las pantallas. Node.js con Express para el servidor. SQLite para la base de datos.

Cómo correrlo

Primero hay que bajar el proyecto e instalar lo que necesita con npm install. Después se arranca el servidor con node server.js y se abre el navegador en http://localhost:3000.
La base de datos no se sube al repositorio, así que hay que tener el archivo agroscan.db en la misma carpeta que server.js.
