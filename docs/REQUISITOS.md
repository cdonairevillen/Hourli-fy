# Requisitos: lo que tienes que hacer tú

Cuentas, claves y decisiones que no puedo hacer por ti. Ordenado por **cuándo** hace falta.
Marca cada casilla al terminarla.

> **Nunca pegues claves ni contraseñas en el chat.** Van directamente en `backend/.env` (o en
> los secretos de Cloud Run al desplegar). En el chat dime solo "hecho".

---

## Ya (para desarrollar en local)

### Admins de `/admin`
- [ ] Añade a `backend/.env` los emails que podrán entrar al panel de admin, separados por comas:
  ```
  ADMIN_EMAILS=["tu-email@ejemplo.com"]
  ```
  Ese usuario tiene que existir en la app (haber entrado al menos una vez). Para usar el
  formulario de login del panel necesita contraseña (si entras con Google, ponla en Mi cuenta).
  Después reinicia la API. Coste: ninguno.

### Nada más
- En local, los emails de "recuperar contraseña" **no se envían**: aparecen en la consola de la
  API, con el link incluido, para que puedas probar el flujo completo. No hace falta ninguna
  cuenta todavía.

---

## Despliegue (fase 5): hecho, la app está en producción

La guía completa, y cómo actualizar, está en [DESPLIEGUE.md](DESPLIEGUE.md). Quedó así:

- [x] **Google Cloud Run** sirve la web y la API en un solo servicio, con la facturación activada.
- [x] **Supabase** (plan gratuito, región UE) como base de datos, con **copia diaria cifrada** por
      GitHub Actions y restauración probada. Saber: el plan gratuito **pausa el proyecto tras 7
      días sin uso** (en vacaciones podría pasar).
- [x] **Emails de recuperación por Gmail** (SMTP con contraseña de aplicación): no hace falta
      dominio. El admin también puede generar el link a mano desde `/admin`.
- [x] **Sin dominio propio**: se usa la URL de Cloud Run. ~~Cloudflare~~ ya no hace falta.
- [ ] **Presupuesto con alerta** (p. ej. 5 €) en *Facturación → Presupuestos*: aplazado por
      decisión del autor (2026-11-20). Recomendable si el uso crece.
- Para más adelante (opcional): un dominio (p. ej. el de la empresa, en Hostinger) permitiría usar
  Resend y una URL más corta. Pasos en DESPLIEGUE.md, 7.2.

---

## Decisiones y textos pendientes

- [x] **Página de privacidad** (`frontend/src/pages/PrivacyPage.tsx`): responsable, contacto,
      regiones y envío por Gmail rellenados. Conviene que la revise alguien con conocimientos
      legales.
- [x] **Privacidad e importador**: la página explica que se guardan el nombre y las horas
      importadas de quien aún no tiene cuenta, cómo reclamarlas y cómo pedir que se borren.
- [ ] **Cronómetro**: al arrancar uno con otro en marcha, ¿se para el anterior (como ahora) o se
      bloquea y avisa?
- [ ] **Contraseñas**: he dejado como norma **mínimo 8 caracteres, sin más reglas** (es lo que
      recomienda hoy el NIST: longitud sí, "mayúscula + número + símbolo" no). Dime si quieres otra.

---

## Resumen de variables nuevas en `backend/.env`

| Variable | Cuándo | Ejemplo |
| --- | --- | --- |
| `ADMIN_EMAILS` | Siempre | `["tu-email@ejemplo.com"]` |
| `EMAIL_BACKEND` | Producción (en local, `console`) | `smtp` |
| `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | Producción, con `smtp` | `tu-cuenta@gmail.com`, contraseña de aplicación, `Hourli-fy <tu-cuenta@gmail.com>` |
| `RESEND_API_KEY` | Solo si algún día se usa Resend (necesita dominio) | `re_...` |

Todas están en `backend/.env.example` (sin valores reales). En producción van en las variables y
secretos de Cloud Run, no en el repo.
