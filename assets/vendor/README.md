# Contenedor MP4 local

`humana-mp4.min.js` incluye únicamente las exportaciones de `mp4-entry.mjs` de **Mediabunny 1.66.8**, compiladas con esbuild 0.28.2. Permite escribir MP4/H.264, incluidos tiempos y metadatos correctos para QuickTime. No carga dependencias ni envía archivos a servicios externos durante la exportación.

La biblioteca conserva su licencia MPL-2.0 en `MEDIABUNNY-LICENSE.txt` y sus avisos en `humana-mp4.min.js.LEGAL.txt`. El código fuente original, sin modificar, está disponible en [el paquete exacto de Mediabunny 1.66.8](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) y en [su repositorio](https://github.com/Vanilagy/mediabunny).

Para regenerar el archivo desde la raíz del proyecto, con Node.js y npm:

```sh
npm install --prefix /tmp/humana-mp4-build --ignore-scripts --no-audit --no-fund mediabunny@1.66.8 esbuild@0.28.2
/tmp/humana-mp4-build/node_modules/.bin/esbuild assets/vendor/mp4-entry.mjs --alias:mediabunny=/tmp/humana-mp4-build/node_modules/mediabunny/dist/modules/src/index.js --bundle --minify --format=iife --global-name=HumanaMp4 --platform=browser --target=es2021 --legal-comments=linked --outfile=assets/vendor/humana-mp4.min.js
```

El proyecto se sigue abriendo directamente con Live Server; no requiere compilar para usarlo.
