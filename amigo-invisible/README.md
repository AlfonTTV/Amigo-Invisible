# Amigo invisible 🎁

Web sencilla para organizar un amigo invisible:

1. Compartes un enlace y cada persona se apunta con su **nombre y correo**.
2. Desde el **panel del organizador** (`/admin`) pones el presupuesto y la fecha.
3. Cuando estéis todos, pulsas **«Hacer sorteo y enviar correos»**.
4. Cada persona recibe un correo con **a quién le toca regalar**. Nadie se toca a sí mismo y nadie se repite.

El organizador **no ve las parejas**, así que también puede participar. Si a alguien no le llega el correo, se le puede reenviar desde el panel sin que tú lo veas.

---

## Paso 1 · Preparar el envío de correos

### Opción A: Resend (la que elegiste)

1. Crea una cuenta en <https://resend.com> (gratis, 100 correos al día).
2. Ve a **API Keys** → **Create API Key** y copia la clave (empieza por `re_`).
3. **Importante:** para enviar correos a otras personas, Resend exige **verificar un dominio propio** (p. ej. `tudominio.com`) en **Domains**. Sin dominio solo te deja enviarte correos a ti mismo.
   - Remitente: `MAIL_FROM` = algo como `sorteo@tudominio.com`.

### Opción B: Brevo (si no tienes dominio)

1. Crea una cuenta en <https://www.brevo.com> (gratis, 300 correos al día).
2. En **Senders, domains & IPs** → **Senders**, añade y verifica tu propio correo (te llega un enlace).
3. En **SMTP & API** → **API Keys**, crea una clave.
4. Usa `BREVO_API_KEY` en lugar de `RESEND_API_KEY`, y `MAIL_FROM` = el correo que verificaste.

## Paso 2 · Subir la web a internet (Render, gratis)

1. Crea una cuenta en <https://github.com> y un repositorio nuevo (puede ser privado). Sube esta carpeta.
2. Crea una cuenta en <https://render.com> e inicia sesión con GitHub.
3. Pulsa **New → Blueprint**, elige tu repositorio y Render leerá `render.yaml`: creará la web y una base de datos gratuita.
4. Te pedirá estas variables:
   | Variable | Qué poner |
   |---|---|
   | `ADMIN_KEY` | Una contraseña que solo sepas tú, para entrar en `/admin` |
   | `RESEND_API_KEY` | La clave de Resend (si usas Brevo, déjala vacía y añade `BREVO_API_KEY` después en **Environment**) |
   | `MAIL_FROM` | El correo remitente |
5. Cuando termine tendrás una dirección tipo `https://amigo-invisible-xxxx.onrender.com`.
   - **Enlace para tus amigos:** esa dirección.
   - **Tu panel:** esa dirección + `/admin`.

> **A tener en cuenta del plan gratuito de Render**
> - Si nadie entra durante 15 minutos la web «se duerme» y la siguiente visita tarda ~1 minuto en cargar. Es normal.
> - La base de datos gratuita dura **30 días**: de sobra para un sorteo, pero no para dejarla todo el año.

## Paso 3 · Usarla

1. Entra en `/admin` con tu `ADMIN_KEY`.
2. Rellena nombre del evento, presupuesto y fecha → **Guardar**.
3. Envíate un **correo de prueba** para comprobar que llega (mira también en spam).
4. Copia el enlace y compártelo.
5. Cuando estéis todos (mínimo 3) → **Hacer sorteo y enviar correos**.

Si te equivocas, puedes **repetir el sorteo** (reabre la inscripción; avisa de que los correos anteriores ya no valen) o **empezar de cero**.

---

## Probar en tu ordenador (opcional)

Necesitas [Node.js](https://nodejs.org) 18 o superior.

```bash
npm install
```

```bash
ADMIN_KEY=prueba MAIL_PROVIDER=console npm start
```

Abre <http://localhost:3000> y <http://localhost:3000/admin>. Con `MAIL_PROVIDER=console` los correos no se envían: se muestran en la terminal.

Pruebas automáticas:

```bash
npm test
```
