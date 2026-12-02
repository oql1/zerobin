# ZeroBin

ZeroBin comparte notas Markdown, texto y fragmentos de código mediante enlaces cifrados. El frontend cifra el contenido con AES-256-GCM en el navegador y coloca la clave en el fragmento `#` del enlace. La contraseña opcional también se usa en el navegador. La API almacena el sobre cifrado y los datos necesarios para gestionar su disponibilidad.

## Enlaces publicados

- **Frontend:** [https://zerobin-nine.vercel.app/](https://zerobin-nine.vercel.app/)
- **API:** [https://zerobin-api.vercel.app/](https://zerobin-api.vercel.app/)

## Arquitectura (Diagramas C4)

### C4 Nivel 1 — Diagrama de Contexto

Quién usa ZeroBin y cómo se conecta con la nube.

```mermaid
flowchart TD
    emisor["Persona: Usuario Emisor\nCrea la nota o archivo y define su expiración"]
    receptor["Persona: Usuario Receptor\nAbre el enlace único y descifra en su equipo"]
    zerobin["Sistema de Software: ZeroBin\nPlataforma web Zero-Knowledge.\nCifra en el navegador y gestiona expiración y borrado seguro"]
    supabase["Sistema Externo: Supabase Cloud\nBase de datos PostgreSQL y Storage privado\npara sobres y archivos cifrados"]

    emisor -->|"Cifra y envía (HTTPS)"| zerobin
    receptor -->|"Descarga y descifra (HTTPS)"| zerobin
    zerobin -->|"Solo datos cifrados"| supabase
```

### C4 Nivel 2 — Diagrama de Contenedores

Cada pieza tiene una responsabilidad clara y separada dentro del límite del sistema ZeroBin. La llave de descifrado nunca sale del navegador; Backend y Supabase solo almacenan datos cifrados.

```mermaid
flowchart TD
    usuario["Usuario Emisor / Receptor\nNavegador Web"]

    subgraph zerobin["Límite del Sistema: ZeroBin"]
        frontend["Contenedor Web: Frontend (Vercel)\nNext.js 16 · React 19 · TypeScript\n- Cifra y descifra en el navegador\n- Editor Markdown, código y archivos\n- Modo demo local (IndexedDB)"]
        backend["API REST: Backend en Go (Vercel)\nGo 1.25 · Echo · GORM\n- Valida tokens derivados (HKDF)\n- Controla expiración y borrado\n- Emite URLs firmadas para archivos"]
        db[("Base de Datos: PostgreSQL (Supabase)\nSobres cifrados, fechas\ny Row Level Security")]
        storage[("Object Storage: Supabase Storage\nBucket privado para archivos\ncifrados hasta 25 MiB")]
    end

    usuario -->|"HTTPS (clave en #hash)"| frontend
    frontend -->|"JSON cifrado + Bearer token"| backend
    frontend -->|"Subida/descarga directa cifrada (URLs firmadas)"| storage
    backend -->|"SQL / TLS"| db
    backend -->|"URLs firmadas y limpieza"| storage
```

### C4 Nivel 3 — Diagrama de Componentes

Componentes internos de Frontend y Backend (`UI → Web Crypto → API → Transport → Service → Repository`).

```mermaid
flowchart LR
    subgraph frontend["Frontend · Next.js"]
        ui["UI y Páginas\nEditor y Visor\nTexto, Markdown y código"]
        crypto["Criptografía\nWeb Crypto\nAES-256-GCM · PBKDF2 · HKDF"]
        files["Archivos\nAdjuntos\nCifrado local y subida directa"]
        api["Red\nCliente API\nEnvía solo sobres cifrados"]

        ui --> crypto
        ui --> files
        files --> crypto
        crypto --> api
    end

    subgraph backend["Backend · Go + Echo"]
        transport["HTTP: Transport\nRutas REST y validación"]
        service["Negocio: Service\nExpiración y Burn-After-Reading"]
        repo["Datos: Repository\nPostgreSQL, Storage y limpieza"]
        domain["Modelos: Domain\nEntidades Share y Attachment"]

        transport --> service
        service --> repo
        service --> domain
        repo --> domain
    end

    api -->|"HTTPS / JSON cifrado"| transport
```

### C4 Nivel 4 — Diagrama de Código

Funciones y estructuras clave del modelo Zero-Knowledge (`urlKey` nunca sale del `#` de la URL; el backend solo indexa por `SHA-256(token)`).

```mermaid
classDiagram
    class CryptoClient {
        <<lib/crypto.ts>>
        +encryptPaste(payload, password?) "IV 12B + PBKDF2/HKDF -> AES-256-GCM"
        +decryptPaste(envelope, urlKey) "Re-deriva clave AES en memoria y descifra"
        +deriveAccessToken(urlKey) "HKDF-SHA256 -> token sin exponer urlKey"
    }

    class Share {
        <<backend/internal/domain/share.go>>
        +string ID
        +time.Time CreatedAt
        +*time.Time ExpiresAt
        +bool BurnAfterReading
        +[]byte IV "12 B"
        +[]byte Salt "16 B"
        +[]byte Ciphertext
    }

    class PastesService {
        <<backend/internal/service/pastes.go>>
        +Create() "Valida sobre y calcula SHA-256(token)"
        +Read() "Consulta vía Repository"
        +Delete() "Elimina vía Repository"
        +Cleanup() "Limpia vencidos vía Repository"
    }

    CryptoClient ..> PastesService : "Envía sobre cifrado y Bearer token"
    PastesService --> Share : "Gestiona"
```

## Desarrollo local

Usa Node.js 24, pnpm y Go 1.25 o posterior. Desde la raíz del repositorio, instala las dependencias y arranca ambos servicios.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000). El comando configura `NEXT_PUBLIC_API_URL` para que el frontend use la API Go en `http://127.0.0.1:8080`. Pulsa `Ctrl+C` para detener ambos servicios.

El repositorio local guarda los sobres cifrados en `backend/.data/`. Usa `ZEROBIN_DATA_DIR` si quieres cambiar ese directorio. También puedes iniciar cada servicio por separado desde la raíz.

```sh
go -C backend run .
NEXT_PUBLIC_API_URL=http://127.0.0.1:8080 pnpm --filter frontend dev
```

El frontend usa IndexedDB para la demo cuando se ejecuta sin `NEXT_PUBLIC_API_URL`. Esos enlaces guardan sus datos en el navegador donde se crearon.

## Flujo de trabajo e integración

- `main`: versión estable.
- `develop`: rama de integración continua.
- `feature/*`: ramas de desarrollo que se integran en `develop` mediante Pull Requests.
- `develop` se integra en `main` mediante Pull Request.
- GitHub Actions valida automáticamente el linter/compilación del frontend y el formato/vet/pruebas/compilación del backend en cada `push` y `pull_request` hacia `develop` y `main`.

## API

| Método y ruta | Uso |
| --- | --- |
| `POST /api/pastes` | Recibe el sobre cifrado como JSON y `Authorization: Bearer <token>`. Devuelve el sobre con `id` y `createdAt`. |
| `GET /api/pastes/{id}` | Requiere el token y devuelve el sobre cifrado. Responde 404 si el token es incorrecto o el contenido no está disponible. |
| `DELETE /api/pastes/{id}` | Requiere el token y elimina el sobre. El frontend llama a esta ruta después de descifrar si se activó el borrado tras la lectura. |
| `GET /api/cleanup` | Elimina los registros y objetos vencidos. Requiere `Authorization: Bearer <CRON_SECRET>`. |

El navegador deriva mediante HKDF un token de acceso de la clave del enlace. El ID se deriva del hash de ese token, que se envía en el encabezado de autorización para crear, consultar o eliminar el sobre. La clave de cifrado permanece en el navegador. El borrado tras la lectura ocurre cuando el cliente envía la eliminación, por lo que dos clientes pueden descargar el sobre antes de que esto suceda.

## Supabase y Vercel

1. Ejecuta [backend/schema.sql](backend/schema.sql) en Supabase. El esquema guarda el contenido cifrado y sus metadatos en columnas separadas de PostgreSQL. Para actualizar desde el esquema anterior sin compatibilidad, ejecuta [backend/reset.sql](backend/reset.sql): reinicia la tabla y elimina las notas existentes.
2. Configura `DATABASE_URL`, `CRON_SECRET` y `ZEROBIN_WEB_ORIGIN` en el backend como variables de entorno secretas (nunca en el repositorio). Obtén `DATABASE_URL` desde **Connect** en Supabase. GORM guarda y consulta los sobres cifrados en PostgreSQL. Para una red sin IPv6, usa el pooler; las consultas son compatibles con el pooler de transacciones. [Opciones de conexión de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres).
3. Define `ZEROBIN_WEB_ORIGIN` con el origen exacto del sitio, por ejemplo `https://zerobin.example.com`. Para un servidor Go con almacenamiento local, configura `ZEROBIN_DATA_DIR` en un volumen persistente y usa `ZEROBIN_BIND_HOST` si el servidor necesita escuchar fuera de localhost. Si usas PostgreSQL con un servidor Go propio, programa una llamada autenticada a `/api/cleanup`.
4. Configura `NEXT_PUBLIC_API_URL` con el origen HTTPS de la API antes de compilar el frontend. Para Vercel, usa `frontend/` como Root Directory y conserva el acceso al workspace raíz. [Configuración de monorepos en Vercel](https://vercel.com/docs/monorepos/monorepo-faq).
5. Las funciones Go de Vercel tienen un límite de 4,5 MB por solicitud y respuesta. El frontend comprueba que la nota cifrada no supere los 4,4 MB. [Límites de Vercel Functions](https://vercel.com/docs/functions/limitations).

## Adjuntos con subida directa

Aplica `backend/schema.sql` al proyecto Supabase que aloja PostgreSQL. Crea un bucket privado llamado `zerobin-attachments` con límite de **26 214 400 bytes (25 MiB)** por objeto. Configura el límite global de Storage al menos al mismo valor. Si restringes los tipos MIME, permite `application/octet-stream` porque los archivos llegan cifrados. [Límites de Supabase Storage](https://supabase.com/docs/guides/storage/uploads/file-limits)

Configura `SUPABASE_URL` y `SUPABASE_SECRET_KEY` solo en el backend, junto con `DATABASE_URL` del mismo proyecto. La aplicación permite hasta tres archivos y 25 MiB cifrados en total por paste. Mantiene un máximo de 32 adjuntos o subidas pendientes para acotar el consumo del bucket. La API entrega URLs firmadas y el navegador transfiere los archivos directamente con Storage. Nombres, tipos y claves de los adjuntos se incluyen dentro de la nota cifrada. [Subidas firmadas de Supabase](https://supabase.com/docs/guides/storage/uploads/standard-uploads#presigned-uploads)

El cron de `/api/cleanup` elimina los objetos de notas borradas o vencidas y los de subidas abandonadas cuando su permiso de subida ya expiró. Si la nota se borra al leer, el navegador obtiene sus adjuntos antes de pedir el borrado y los conserva en memoria mientras se muestra la nota.

## Verificación

```sh
go -C backend test ./...
go -C backend vet ./...
pnpm --filter frontend lint
NEXT_PUBLIC_API_URL=http://127.0.0.1:8080 pnpm --filter frontend build
```
