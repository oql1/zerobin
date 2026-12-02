# Arquitectura de ZeroBin (Diagramas C4)

---

## Nivel 1 — Diagrama de Contexto

Muestra quién interactúa con ZeroBin y qué sistemas externos participan en el flujo Zero-Knowledge.

```mermaid
flowchart TB
    emisor(["Usuario Emisor\nCrea notas, código o archivos cifrados\ny define expiración (10m–30d) o Burn-After-Reading"])
    receptor(["Usuario Receptor\nAbre el enlace /p/id#urlKey\ny descifra el contenido en su navegador"])

    zerobin["ZeroBin\nSistema de Software\nCifrado AES-256-GCM en el cliente\ny gestión de sobres cifrados sin acceso a claves"]

    supabase[("Supabase Cloud\nSistema Externo\nPostgreSQL para sobres cifrados\ny Storage privado para adjuntos")]
    cron(["Vercel Cron\nSistema Externo\nEjecuta limpieza diaria 03:00 UTC"])

    emisor -->|"Cifra y envía sobres/archivos (HTTPS)"| zerobin
    receptor -->|"Descarga y descifra localmente (HTTPS)"| zerobin
    zerobin -->|"Persiste solo datos cifrados y metadatos"| supabase
    cron -->|"GET /api/cleanup (Bearer CRON_SECRET)"| zerobin

    classDef person fill:#065f46,stroke:#34d399,color:#ecfdf5,stroke-width:1.5px
    classDef system fill:#1e293b,stroke:#38bdf8,color:#f8fafc,stroke-width:2px
    classDef external fill:#334155,stroke:#94a3b8,color:#f1f5f9,stroke-width:1.5px

    class emisor,receptor person
    class zerobin system
    class supabase,cron external
```

---

## Nivel 2 — Diagrama de Contenedores

Muestra los contenedores desplegados, sus tecnologías y el flujo de datos cifrados. La clave `urlKey` permanece siempre en el fragmento `#` de la URL y nunca se envía al servidor.

```mermaid
flowchart TB
    usuario(["Navegador del Usuario\nEmisor / Receptor"])

    subgraph boundary["Límite del Sistema: ZeroBin"]
        frontend["Frontend Web (Vercel)\nNext.js 16 · React 19 · TypeScript\n• Editor Markdown, código y adjuntos\n• Cifrado/descifrado AES-256-GCM en cliente\n• Derivación de token HKDF-SHA256"]

        backend["API REST (Vercel)\nGo 1.25 · Echo · GORM\n• Valida sobres y token Bearer (SHA-256)\n• Controla expiración y Burn-After-Reading\n• Firma URLs de subida/descarga"]

        db[("Base de Datos (Supabase)\nPostgreSQL\n• Tablas public.shares y public.attachments\n• Row Level Security")]

        storage[("Object Storage (Supabase)\nBucket: zerobin-attachments\n• Archivos cifrados hasta 25 MiB\n• Máx. 3 adjuntos por paste")]

        idb[("IndexedDB (Navegador)\nAlmacenamiento Local Demo\n• Activo solo sin NEXT_PUBLIC_API_URL")]
    end

    usuario -->|"HTTPS (clave en #hash)"| frontend
    frontend -->|"HTTPS / JSON cifrado + Bearer token"| backend
    frontend -->|"PUT / GET binario cifrado (URL firmada)"| storage
    frontend -.->|"Fallback modo demo"| idb
    backend -->|"SQL / TLS (PreferSimpleProtocol)"| db
    backend -->|"Presign URLs y limpieza de objetos"| storage

    classDef user fill:#065f46,stroke:#34d399,color:#ecfdf5,stroke-width:1.5px
    classDef web fill:#0f172a,stroke:#38bdf8,color:#f8fafc,stroke-width:1.5px
    classDef api fill:#0f172a,stroke:#818cf8,color:#f8fafc,stroke-width:1.5px
    classDef store fill:#1e293b,stroke:#f59e0b,color:#fef3c7,stroke-width:1.5px

    class usuario user
    class frontend web
    class backend api
    class db,storage,idb store
```

---

## Nivel 3 — Diagrama de Componentes

Detalla los módulos internos de `frontend/src/` y `backend/internal/`.

```mermaid
flowchart LR
    subgraph fe["Frontend · frontend/src/"]
        direction TB
        ui["App Router y Componentes\napp/page.tsx · app/p/[id]/page.tsx\nPasteEditor · PasteViewer · CodeEditor · MarkdownRenderer"]
        crypto["Criptografía\nlib/crypto.ts\nPBKDF2 + HKDF + AES-256-GCM"]
        attachFe["Adjuntos Cliente\nlib/attachments.ts\nCifrado independiente por archivo + PUT/GET"]
        apiClient["Cliente API y Caché\nlib/api.ts · lib/creation.ts\nEnvío de sobres y estado de creación"]

        ui --> crypto
        ui --> attachFe
        attachFe --> crypto
        ui --> apiClient
        crypto --> apiClient
    end

    subgraph be["Backend · backend/internal/"]
        direction TB
        transport["Transport (HTTP)\ntransport/routes.go · pastes.go · attachments.go · http.go\nCORS · Cache-Control: no-store · CRON_SECRET"]
        service["Service (Negocio)\nservice/pastes.go · service/attachments.go\nSHA-256(token) · expiración · Burn-After-Reading"]
        repo["Repository (Datos)\nrepository/postgres.go · attachments.go · storage.go · local.go\nGORM · Supabase Storage · fallback .data/"]
        domain["Domain (Modelos)\ndomain/share.go · domain/attachment.go"]

        transport --> service
        service --> repo
        service --> domain
        repo --> domain
    end

    apiClient -->|"POST/GET/DELETE /api/pastes"| transport
    attachFe -->|"POST/GET /api/pastes/attachments"| transport

    classDef feNode fill:#0f172a,stroke:#38bdf8,color:#f8fafc,stroke-width:1.5px
    classDef beNode fill:#0f172a,stroke:#818cf8,color:#f8fafc,stroke-width:1.5px

    class ui,crypto,attachFe,apiClient feNode
    class transport,service,repo,domain beNode
```

---

## Nivel 4 — Diagrama de Código

Estructuras y funciones clave del protocolo Zero-Knowledge.

```mermaid
classDiagram
    class CryptoClient {
        <<lib/crypto.ts>>
        +encryptPaste(payload, password, urlKey) EncryptionResult
        +decryptPaste(params) PastePayload
        +deriveAccessToken(urlKey) string
    }

    class AttachmentsClient {
        <<lib/attachments.ts>>
        +uploadAttachments(files, urlKey) List~PasteAttachment~
        +downloadAttachment(pasteId, attachment, urlKey) Blob
    }

    class PastesService {
        <<service/pastes.go>>
        -repository Repository
        -attachments Attachments
        +Create(ctx, share, token, attachmentIDs) Share
        +Read(ctx, id, token) Share
        +Delete(ctx, id, token) error
        +Cleanup(ctx) error
    }

    class AttachmentsService {
        <<service/attachments.go>>
        -repo AttachmentRepository
        -storage AttachmentStorage
        +Reserve(ctx, token, sizes) List~Upload~
        +Download(ctx, pasteID, id, token) string
        +Cleanup(ctx) error
    }

    class Share {
        <<domain/share.go>>
        +string ID
        +Time CreatedAt
        +Time ExpiresAt
        +bool BurnAfterReading
        +bool HasPassword
        +bytes IV
        +bytes Salt
        +bytes Ciphertext
    }

    class Attachment {
        <<domain/attachment.go>>
        +string ID
        +string ShareID
        +string Owner
        +int64 Size
        +Time CreatedAt
        +Time ExpiresAt
        +bool Uploaded
    }

    CryptoClient ..> PastesService : "Sobre cifrado y Bearer token"
    AttachmentsClient ..> AttachmentsService : "Reserva URLs firmadas"
    PastesService --> Share : "Valida y persiste"
    PastesService o-- AttachmentsService : "Opcional"
    AttachmentsService --> Attachment : "Gestiona ciclo de vida"
```
