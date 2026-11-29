# AI Solver Universal (Tampermonkey + Node + Gemini)

> **Proyecto terminado y archivado.** Se usó y ya no recibe actualizaciones; queda como muestra de trabajo.

Script de Tampermonkey con una ventana flotante que toma las preguntas de la página (texto y opciones), las manda a un backend propio en Node y muestra la respuesta. El backend usa Google Gemini con rotación de claves y varios modelos de respaldo, y OpenRouter como alternativa.

- `script.user.js`: script del navegador (UI flotante, arrastrar y soltar, extracción del contenido).
- `server.js`: API en Node/Express que consulta Gemini y OpenRouter.
- `nginx_config.txt`: proxy local hacia el backend.
- Las claves van en un `.env` (ver `.env.example`).

---

# Ecosistema Local Senior V3.2 (NGINX -> Node -> Gemini)

Flujo de datos: **Explorador -> NGINX (survey-bot.local) -> Node (Port 25566) -> Gemini API**.

## 🛠️ Configuración de Red (Sigue estos pasos EXACTOS)

### 1. Mapeo de Dominio (Hosts)
Abre PowerShell como Administrador y ejecuta:
```powershell
Add-Content -Path C:\Windows\System32\drivers\etc\hosts -Value "`r`n127.0.0.1 survey-bot.local"
```

### 2. Configuración de NGINX
Copia el contenido de `nginx_config.txt` en tu archivo de configuración de NGINX y reinicia el servicio:
```bash
nginx -s reload
```

### 3. Levantar Backend
Asegúrate de tener tu API Key en `.env` y ejecuta:
```bash
npm install
npm start
```

## 🔐 Modo Seguro (Chrome)
Para leer dentro de Iframes de otros dominios, ejecuta Chrome deshabilitando la seguridad:
```bash
chrome.exe --user-data-dir="C:/chrome_dev" --disable-web-security --disable-site-isolation-trials
```

## ⚡ Verificación
Abre en el navegador: `http://survey-bot.local`. Deberías recibir un error de NGINX "Bad Gateway" si Node está apagado, o nada si Node está encendido (pero el proxy estará funcionando).
