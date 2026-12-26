# Mi Diario de Comidas

Aplicación web instalable para registrar comidas, agua y ejercicio. Funciona sin conexión y conserva los datos únicamente en el navegador del dispositivo; no tiene cuentas, servidores de datos ni analítica.

## Uso en el celular

1. Abrir la dirección HTTPS oficial en Chrome para Android o Safari para iPhone.
2. Instalar la app: en Android, **Instalar app** o **Añadir a pantalla de inicio**; en iPhone, **Compartir → Añadir a pantalla de inicio**.
3. Abrir siempre la app desde su ícono. Una pestaña y la app instalada pueden usar almacenamientos distintos en algunos teléfonos.
4. Exportar un respaldo desde **Exportar copia** de vez en cuando. La app guarda en el dispositivo, así que borrar sus datos o cambiar de teléfono requiere restaurar ese archivo.

El archivo `seguimiento_comidas.html` es solo un aviso para quien conserve una copia descargada de la versión anterior. La versión compatible es `index.html`, publicada junto con el manifiesto, el service worker y los iconos.

## Desarrollo

No requiere compilación. Para servirla localmente:

```powershell
node scripts/serve.js
```

Luego abrir `http://127.0.0.1:4173`. El service worker y la instalación funcionan en `localhost`/`127.0.0.1`; en producción se necesita HTTPS.

Pruebas de navegador:

```powershell
npm install
npx playwright install chromium
npm test
```

Las pruebas cubren persistencia después de recargar y cerrar, funcionamiento sin conexión, cuota llena con reintento, datos corruptos, respaldos y alcance de la caché del service worker.

Los iconos se regeneran con `python scripts/generate_icons.py` (requiere Pillow).

## Publicación

El sitio debe conservar la misma URL y el mismo dominio. Cambiarlos crea un origen nuevo y el almacenamiento local anterior deja de ser accesible; en ese caso hay que exportar el diario antes del traslado e importarlo después.

El respaldo JSON mantiene la versión 4 del formato. La clave de USDA se guarda aparte y nunca se incluye en la exportación. El service worker solo almacena recursos del mismo origen; las búsquedas externas a USDA no se guardan en caché.
