# Inventario de insumos – Pollería Grupo 5

App web del formato de inventario (ALM-FOR-01 a 05) conectada a una base de datos en **Supabase** y publicada en **Render**.

- `index.html`: la app completa (Hoja 1 Inventario, Hoja 2 Conteo por áreas, Hoja 3 Ingresos y vencimientos, Vencimientos próximos, Historial, Bitácora y Administración).
- `config.js`: dirección del proyecto de Supabase y su clave publicable (es pública por diseño; la seguridad la dan el ingreso con usuario y las reglas RLS).
- `supabase/seed_catalogo.sql`: catálogo inicial (áreas, categorías, 49 insumos y en qué áreas se cuenta cada uno).

## Usuarios y permisos

| Rol | Puede |
|---|---|
| **admin** | Todo: guardar, corregir, eliminar inventarios; usuarios, sedes, insumos y conexión con Make |
| **editor** (almacenero) | Registrar inventarios y corregirlos (con motivo), enviar a Google Sheets |
| **lector** | Consultar y exportar a Excel |

El primer usuario que se registra queda como admin. Para agregar más, el admin entra a **Administración › Usuarios** y elige:

- **Enviar invitación:** llega un correo con enlace; la persona crea su contraseña y entra con el rol asignado.
- **Crear con clave temporal:** sin correo; la persona cambia la clave al primer ingreso.

Ambas usan la función segura `supabase/functions/gestionar-usuarios` (solo responde a un admin activo). Quien se registre solo desde la pantalla de ingreso queda inactivo hasta que un admin lo active.

> El correo gratuito de Supabase solo envía a los miembros de la cuenta de Supabase. Para invitar a cualquier correo hay que conectar un SMTP propio (Authentication › Emails › SMTP Settings).

## Controles

- Un solo inventario por **sede + fecha + turno** (la base de datos lo impide).
- Toda corrección pide **motivo** y queda en `correcciones` y en la bitácora.
- Si otra persona modificó el inventario después de que lo abriste, el guardado se rechaza (control de versión).
- Solo se puede contar un insumo en las áreas que tiene asignadas.
- No se aceptan cantidades negativas, fechas futuras ni temperaturas fuera de rango.
- La **bitácora** no se puede editar ni borrar; la hora y el usuario los pone el servidor.
- No se puede eliminar un insumo o una sede que ya se usó: se desactiva.
- Siempre queda al menos un admin activo.
- Guardar, corregir y eliminar se hacen en una sola transacción (`guardar_inventario`, `eliminar_inventario`).

## Modelo de datos

```mermaid
erDiagram
  sedes ||--o{ inventarios : tiene
  categorias ||--o{ insumos : agrupa
  unidades ||--o{ insumos : mide
  tipos_almacenamiento ||--o{ insumos : clasifica
  insumos ||--o{ insumo_areas : "se cuenta en"
  areas ||--o{ insumo_areas : contiene
  inventarios ||--o{ inventario_detalle : "Hoja 1"
  insumos ||--o{ inventario_detalle : ""
  inventarios ||--o{ inventario_areas : "Hoja 2 (quién y hora)"
  areas ||--o{ inventario_areas : ""
  inventarios ||--o{ conteos_area : "Hoja 2 (cantidades)"
  insumo_areas ||--o{ conteos_area : "solo áreas asignadas"
  inventarios ||--o{ ingresos : "Hoja 3"
  insumos ||--o{ ingresos : ""
  proveedores ||--o{ ingresos : entrega
  inventarios ||--o{ correcciones : "motivos"
  inventarios ||--o{ bitacora : ""
  perfiles ||--o{ inventarios : "creó / modificó"
```

Vistas de consulta: `v_inventarios` (historial con resumen), `v_inventario_detalle` (stock teórico, conteo físico, diferencia y vencimiento por insumo) y `v_lotes_vencimiento`.

## Despliegue

Sitio estático en Render: sin comando de compilación, carpeta de publicación `./`. Cada cambio en la rama `main` se publica solo.
