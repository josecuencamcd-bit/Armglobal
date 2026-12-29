import nodemailer from "nodemailer";
import { telefonoWa } from "@/lib/whatsapp";

/**
 * Reemplaza avisoA_/avisoAdmin_ de Code.gs (correo HTML con logo negro +
 * botón amarillo a los admins/pastores) y el mailer nativo de Supabase Auth
 * (que en el plan free no deja personalizar la plantilla sin SMTP propio).
 * Mandamos nosotros el HTML, con el mismo layout que ya usaba la app vieja.
 *
 * Envío vía Gmail SMTP (cuenta armglobal.informacion@gmail.com +
 * contraseña de aplicación) en vez de Resend: sin dominio propio
 * verificado, el remitente de prueba de Resend (onboarding@resend.dev)
 * solo entrega al correo del dueño de la cuenta de Resend — a nadie más
 * (3-dic, confirmado en los logs de Vercel: "solo puedes enviar correos de
 * prueba a tu propio correo"). Gmail con contraseña de aplicación no tiene
 * esa restricción y no exige dominio propio, a cambio de un tope de ~500
 * correos/día (de sobra para esta app) — decisión de José (3-dic): usar
 * "la alternativa sin costo" en vez de comprar un dominio.
 */
const GMAIL_USER = process.env.GMAIL_USER ?? "armglobal.informacion@gmail.com";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const FROM = `armglobal <${GMAIL_USER}>`;

export const APP_URL = "https://armglobal-gnmj.vercel.app";
const LOGO_URL = `${APP_URL}/icon-512.png`;

/** Forma común que usan todas las funciones de este archivo — el mismo
 * payload que antes armaban para Resend, ahora traducido a las opciones de
 * nodemailer/Gmail SMTP dentro de esta función. */
type EnviarPayload = {
  from: string;
  to: string | string[];
  bcc?: string | string[];
  subject: string;
  html: string;
  text?: string;
};

/** Interruptor para pausar el envío real de correos sin tocar código — útil
 * mientras se prueba el cambio de Resend a Gmail y no se quiere llenar de
 * correos a las personas (3-dic, José: "podemos dejar detenido el envío de
 * mail por ahora para no llenar de mail a las personas"). Con
 * CORREOS_PAUSADOS=1 en Vercel, cada llamado queda registrado en los logs
 * pero no sale ningún correo real; se reactiva solo cambiando esa variable,
 * sin redeploy. */
const CORREOS_PAUSADOS = process.env.CORREOS_PAUSADOS === "1";

async function enviar(payload: EnviarPayload): Promise<void> {
  if (CORREOS_PAUSADOS) {
    console.log(
      `[correos pausados] se habría enviado "${payload.subject}" a ${
        Array.isArray(payload.to) ? payload.to.join(", ") : payload.to
      }`
    );
    return;
  }
  await transporter.sendMail({
    from: payload.from,
    to: payload.to,
    bcc: payload.bcc,
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });
}

function layout(opts: {
  etiqueta?: string;
  titulo: string;
  parrafos: string[];
  datos?: [string, string][];
  codigoGrande?: string;
  botonTexto?: string;
  botonUrl?: string;
}) {
  const esc = (t: string) =>
    String(t ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br>");
  const filas = (opts.datos ?? [])
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:7px 10px 7px 0;color:#777;width:34%;vertical-align:top;border-top:1px solid #eee">${esc(
          k
        )}</td><td style="padding:7px 0;border-top:1px solid #eee"><b>${esc(v)}</b></td></tr>`
    )
    .join("");
  return `<div style="background:#f4f4f4;padding:20px 10px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden">
    <div style="background:#111;padding:14px 18px">
      <img src="${LOGO_URL}" width="36" height="36" alt="armglobal" style="display:block;border:0">
    </div>
    <div style="padding:22px 22px 8px">
      <div style="font-size:12px;letter-spacing:1px;color:#b45309;font-weight:bold">${esc(
        opts.etiqueta ?? "ARMGLOBAL"
      )}</div>
      <div style="font-size:20px;font-weight:bold;color:#111;margin:6px 0 14px">${esc(opts.titulo)}</div>
      ${opts.parrafos.map((p) => `<p style="font-size:14px;color:#222;margin:0 0 12px">${esc(p)}</p>`).join("")}
      ${filas ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;color:#222;margin-top:6px">${filas}</table>` : ""}
      ${
        opts.codigoGrande
          ? `<div style="text-align:center;margin:18px 0 4px"><span style="display:inline-block;background:#f4f4f4;border-radius:10px;padding:14px 22px;font-size:30px;font-weight:bold;letter-spacing:6px;color:#111">${esc(
              opts.codigoGrande
            )}</span></div>`
          : ""
      }
    </div>
    ${
      opts.botonTexto && opts.botonUrl
        ? `<div style="padding:16px 22px 24px">
      <a href="${opts.botonUrl}" style="display:inline-block;background:#ffd23f;color:#111;font-weight:bold;text-decoration:none;border-radius:10px;padding:12px 22px;font-size:15px">${esc(
          opts.botonTexto
        )}</a>
    </div>`
        : `<div style="padding:0 22px 24px"></div>`
    }
  </div>
</div>`;
}

/** Reemplaza api_olvide/api_restablecer de Code.gs: un código de 6 dígitos
 * que la persona escribe en la misma pantalla de login, no un link. */
export async function enviarCodigoRecuperarClave(correo: string, codigo: string) {
  return enviar({
    from: FROM,
    to: correo,
    subject: "Tu código para recuperar la clave — armglobal",
    html: layout({
      etiqueta: "RECUPERAR CLAVE",
      titulo: "Tu código de verificación",
      parrafos: [
        "Pediste recuperar el acceso a tu cuenta. Escribe este código en la app para definir tu clave nueva.",
        "Vence en 15 minutos. Si no fuiste tú, ignora este correo — tu cuenta sigue segura.",
      ],
      codigoGrande: codigo,
    }),
  });
}

/** Resultado de una solicitud de acceso (api_accesoResolver, correo al
 * solicitante — no al admin). Si fue aprobada ya puede entrar con la clave
 * que eligió al pedir el acceso; no hace falta un link de recuperación. */
export async function avisarResultadoAcceso(correo: string, nombre: string, aprobado: boolean) {
  return enviar({
    from: FROM,
    to: correo,
    subject: aprobado ? "Tu acceso fue aprobado — armglobal" : "Tu solicitud de acceso — armglobal",
    html: layout({
      etiqueta: "ACCESO A LA APP",
      titulo: aprobado ? `¡Bienvenido, ${nombre}!` : "Sobre tu solicitud",
      parrafos: aprobado
        ? ["Tu acceso a la app de armglobal fue aprobado. Entra con tu correo y la clave que elegiste al pedir el acceso."]
        : ["Tu solicitud de acceso no fue aprobada. Si crees que es un error, habla con el administrador."],
      botonTexto: aprobado ? "Entrar a la app" : "Ir a la app",
      botonUrl: aprobado ? `${APP_URL}/login` : APP_URL,
    }),
  });
}

/** Cuando un líder agrega a alguien a su equipo (POST /api/integrantes) con
 * correo, se le crea la cuenta sola (bloqueado:false, clave al azar que
 * nadie conoce) y se le manda este correo — entra con su correo, toca
 * "¿Olvidaste tu clave?" y define la suya con el código de 6 dígitos que ya
 * manda /api/auth/codigo. No hace falta una clave inicial ni un link de
 * recuperación distinto: reusa ese mismo flujo ya construido. */
export async function enviarBienvenidaIntegrante(correo: string, nombre: string, equipo: string) {
  return enviar({
    from: FROM,
    to: correo,
    subject: "Te invitaron a la app de armglobal",
    html: layout({
      etiqueta: "BIENVENIDA",
      titulo: `¡Hola, ${nombre}!`,
      parrafos: [
        `Te agregaron al equipo de ${equipo} en armglobal y ya tienes tu cuenta lista.`,
        "Para entrar: toca el botón, escribe este mismo correo y elige \"¿Olvidaste tu clave?\" — te va a llegar un código de 6 dígitos para que definas tu propia clave.",
      ],
      botonTexto: "Entrar a la app",
      botonUrl: `${APP_URL}/login?correo=${encodeURIComponent(correo)}`,
    }),
  });
}

/** Reemplaza avisoAdmin_: notifica a uno o más admins de algo que necesita su acción. */
export async function avisarAdmins(opts: {
  destinatarios: string[];
  asunto: string;
  titulo: string;
  datos: [string, string][];
  nota?: string;
  botonTexto?: string;
}) {
  const destinatarios = opts.destinatarios.filter(Boolean);
  if (!destinatarios.length) return;
  return enviar({
    from: FROM,
    to: destinatarios,
    subject: opts.asunto,
    html: layout({
      etiqueta: "TE ESPERA UNA APROBACIÓN",
      titulo: opts.titulo,
      parrafos: opts.nota ? [opts.nota] : [],
      datos: opts.datos,
      botonTexto: opts.botonTexto ?? "Abrir la app",
      botonUrl: APP_URL,
    }),
  });
}

/** Avisa a un integrante (no necesariamente tiene cuenta en la app — por
 * eso es un correo directo, no un avisarAdmins) que su líder le asignó una
 * actividad puntual en "Asignación de actividades". */
export async function avisarActividad(opts: {
  correo: string;
  nombre: string;
  actividad: string;
  area: string;
  campus: string;
  fechaLimite: string;
  asignadoPor: string;
}) {
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: `Nueva actividad en ${opts.area} — armglobal`,
    html: layout({
      etiqueta: "ASIGNACIÓN DE ACTIVIDADES",
      titulo: `Hola ${opts.nombre}, tienes una actividad nueva`,
      parrafos: [opts.actividad],
      datos: [
        ["Equipo", `${opts.area} · ${opts.campus}`],
        ["Fecha límite", opts.fechaLimite],
        ["Asignada por", opts.asignadoPor],
      ],
    }),
  });
}

/** Botón "PDF, Excel o correo" → "Enviar por correo" del modal de
 * Compartir: manda el mismo texto que se ve en el cuadro de WhatsApp,
 * como HTML preformateado (los *asteriscos* pasan a negrita) y también
 * en texto plano. */
export async function enviarReporte(destinatario: string, asunto: string, titulo: string, texto: string) {
  const esc = (t: string) =>
    String(t ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const cuerpo = esc(texto)
    .split("\n")
    .map((l) => l.replace(/\*(.+?)\*/g, "<b>$1</b>") || "&nbsp;")
    .join("<br>");
  return enviar({
    from: FROM,
    to: destinatario,
    subject: asunto,
    html: `<div style="background:#f4f4f4;padding:20px 10px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden">
    <div style="background:#111;padding:14px 18px">
      <img src="${LOGO_URL}" width="36" height="36" alt="armglobal" style="display:block;border:0">
    </div>
    <div style="padding:22px">
      <div style="font-size:12px;letter-spacing:1px;color:#b45309;font-weight:bold">REPORTE</div>
      <div style="font-size:20px;font-weight:bold;color:#111;margin:6px 0 14px">${esc(titulo)}</div>
      <div style="font-size:14px;color:#222;line-height:1.6">${cuerpo}</div>
    </div>
  </div>
</div>`,
    text: texto,
  });
}

/** Avisa a quien gestiona Merch (área/sirve Merch + Admin app) que llegó
 * una solicitud de compra nueva — desde la vitrina pública o desde el
 * catálogo dentro de la app — para que valide el comprobante y la
 * resuelva (Reservar o Rechazar) desde Mi equipo → Merch. */
export async function avisarNuevaSolicitudMerch(opts: {
  destinatarios: string[];
  producto: string;
  cantidad: number;
  solicitante: string;
  contacto: string;
  metodoPago: string | null;
  campus: string;
  nota?: string | null;
}) {
  const destinatarios = opts.destinatarios.filter(Boolean);
  if (!destinatarios.length) return;
  return avisarAdmins({
    destinatarios,
    asunto: `Nueva solicitud de compra: ${opts.producto}`,
    titulo: "Alguien pidió comprar en Merch",
    datos: [
      ["Producto", `${opts.producto} × ${opts.cantidad}`],
      ["Quién pide", opts.solicitante],
      ["Contacto", opts.contacto],
      ["Pago", opts.metodoPago ?? "—"],
      ["Campus", opts.campus],
      ...(opts.nota ? [["Nota", opts.nota] as [string, string]] : []),
    ],
    nota: "Valida el comprobante y resuélvela desde Mi equipo → Merch (Aprobar pago reserva el stock y avisa al comprador; Entregar cierra la venta).",
  });
}

function clp(n: number): string {
  return n.toLocaleString("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
}

/** Confirma al comprador, apenas pide por el link de la vitrina o desde el
 * catálogo dentro de la app, que su solicitud quedó registrada — antes
 * solo se avisaba a quien gestiona Merch; el comprador no recibía nada
 * hasta que alguien la resolvía (29-nov, José: "que le llegue a la persona
 * una notificación... de esa manera se le llega una copia a su correo",
 * con el producto, la descripción y el monto bien ordenados). */
export async function avisarSolicitudRecibidaMerch(opts: {
  correo: string;
  nombre: string;
  producto: string;
  descripcion?: string | null;
  cantidad: number;
  monto: number;
  metodoPago: string;
  nota?: string | null;
  // Contacto de quien lidera Merch en ese campus (p.ej. Jennifer) — se saca
  // de su perfil, no hay que esperar a que resuelva la solicitud para que
  // el comprador tenga cómo escribirle (29-nov, José: "el número de WhatsApp
  // de Jennifer está en la aplicación, puedes extraer esa información").
  contactoNombre?: string | null;
  contactoTelefono?: string | null;
}) {
  const titulo = `Recibimos tu solicitud — ${opts.producto}`;
  const whatsappNumero = opts.contactoTelefono ? telefonoWa(opts.contactoTelefono) : "";
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: titulo,
    html: layout({
      etiqueta: "MERCH",
      titulo,
      parrafos: [
        `¡Hola ${opts.nombre}! Recibimos tu solicitud y quedó registrada.`,
        opts.metodoPago === "Transferencia"
          ? "En cuanto validemos tu pago te avisamos por este mismo correo con el día y horario para retirarlo."
          : "Te vamos a avisar por este mismo correo apenas quede aprobada, con los detalles para retirarlo.",
        // 29-nov, José: "el dato de WhatsApp es por si acaso alguien quiere
        // de alguna forma escribirle por interno... para mayor información
        // comunícate a este número" — deja clara la razón del botón.
        ...(whatsappNumero ? ["Para más información, comunícate a este número:"] : []),
      ],
      datos: [
        ["Producto", opts.producto],
        ...(opts.descripcion ? [["Descripción", opts.descripcion] as [string, string]] : []),
        ["Cantidad", String(opts.cantidad)],
        ["Total", clp(opts.monto)],
        ["Pago", opts.metodoPago],
        ...(opts.nota ? [["Tu nota", opts.nota] as [string, string]] : []),
      ],
      ...(whatsappNumero && opts.contactoNombre
        ? { botonTexto: `Escribir por WhatsApp a ${opts.contactoNombre}`, botonUrl: `https://wa.me/${whatsappNumero}` }
        : {}),
    }),
  });
}

/** Igual que avisarNuevaSolicitudMerch pero para un pedido de varios
 * productos a la vez (carrito) — una sola fila por ítem en vez de un correo
 * por producto (José, 29-nov: "la persona selecciona y luego en el carrito
 * llega el momento de pago hay llena todos los datos"). */
export async function avisarNuevoPedidoMerch(opts: {
  destinatarios: string[];
  items: { producto: string; cantidad: number; varianteLabel?: string | null }[];
  total: number;
  solicitante: string;
  contacto: string;
  metodoPago: string | null;
  campus: string;
  nota?: string | null;
}) {
  const destinatarios = opts.destinatarios.filter(Boolean);
  if (!destinatarios.length) return;
  return avisarAdmins({
    destinatarios,
    asunto: `Nuevo pedido (${opts.items.length} productos): ${opts.solicitante}`,
    titulo: "Alguien pidió comprar varios productos de Merch",
    datos: [
      ...opts.items.map((it): [string, string] => [
        it.varianteLabel ? `${it.producto} (${it.varianteLabel})` : it.producto,
        `× ${it.cantidad}`,
      ]),
      ["Total", clp(opts.total)],
      ["Quién pide", opts.solicitante],
      ["Contacto", opts.contacto],
      ["Pago", opts.metodoPago ?? "—"],
      ["Campus", opts.campus],
      ...(opts.nota ? [["Nota", opts.nota] as [string, string]] : []),
    ],
    nota: "Cada producto queda como una solicitud propia — resuélvelas desde Mi equipo → Merch (Aprobar pago reserva el stock y avisa al comprador; Entregar cierra la venta).",
  });
}

/** Igual que avisarSolicitudRecibidaMerch pero para un pedido de varios
 * productos a la vez (carrito): un solo correo de confirmación con el
 * detalle de todo lo pedido y el total, en vez de uno por producto. */
export async function avisarPedidoRecibidoMerch(opts: {
  correo: string;
  nombre: string;
  items: { producto: string; cantidad: number; varianteLabel?: string | null }[];
  total: number;
  metodoPago: string;
  nota?: string | null;
  contactoNombre?: string | null;
  contactoTelefono?: string | null;
}) {
  const titulo = `Recibimos tu pedido — ${opts.items.length} producto${opts.items.length === 1 ? "" : "s"}`;
  const whatsappNumero = opts.contactoTelefono ? telefonoWa(opts.contactoTelefono) : "";
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: titulo,
    html: layout({
      etiqueta: "MERCH",
      titulo,
      parrafos: [
        `¡Hola ${opts.nombre}! Recibimos tu pedido y quedó registrado.`,
        opts.metodoPago === "Transferencia"
          ? "En cuanto validemos tu pago te avisamos por este mismo correo con el día y horario para retirarlo."
          : "Te vamos a avisar por este mismo correo apenas quede aprobado, con los detalles para retirarlo.",
        ...(whatsappNumero ? ["Para más información, comunícate a este número:"] : []),
      ],
      datos: [
        ...opts.items.map((it): [string, string] => [
          it.varianteLabel ? `${it.producto} (${it.varianteLabel})` : it.producto,
          `× ${it.cantidad}`,
        ]),
        ["Total", clp(opts.total)],
        ["Pago", opts.metodoPago],
        ...(opts.nota ? [["Tu nota", opts.nota] as [string, string]] : []),
      ],
      ...(whatsappNumero && opts.contactoNombre
        ? { botonTexto: `Escribir por WhatsApp a ${opts.contactoNombre}`, botonUrl: `https://wa.me/${whatsappNumero}` }
        : {}),
    }),
  });
}

/** Avisa al comprador el resultado de su solicitud de compra de Merch:
 * Reservada (con la nota de cuándo/dónde retirar), Entregada (venta
 * cerrada, ya retiró), Rechazada (no se pudo validar el pago, o — con
 * `vencida: true` — la reserva se anuló sola por no retirarse a tiempo) o
 * Anulada (28-nov: se deshizo una venta que ya estaba Entregada, por
 * error). Al Reservar (29-nov, José: "tienes 7 días para retirar, si no tu
 * reserva quedaría anulada") siempre se agrega el aviso de vigencia según
 * `venceEn`, además de la nota libre que haya dejado quien resolvió (p.ej.
 * el día/horario puntual de retiro cuando el pago fue por transferencia).
 * `contactoNombre`/`contactoTelefono` son de quien resolvió la solicitud
 * (Jennifer, José, etc.) — ya están en su perfil, así que el correo agrega
 * solo un botón "Escribir por WhatsApp" en vez de que la encargada tenga
 * que escribir su propio número a mano cada vez (29-nov, José: "como tú en
 * la base de datos tienes los datos de Jennifer"). */
export async function avisarResultadoSolicitudMerch(opts: {
  correo: string;
  nombre: string;
  producto: string;
  descripcion?: string | null;
  cantidad?: number;
  monto?: number | null;
  estado: "Reservada" | "Entregada" | "Rechazada" | "Anulada";
  nota?: string | null;
  venceEn?: string | null;
  vencida?: boolean;
  contactoNombre?: string | null;
  contactoTelefono?: string | null;
}) {
  // Vercel corre estas funciones en UTC — sin forzar timeZone acá, la fecha
  // del correo queda calculada en horario UTC (y en Chile, Brasil, etc.
  // sale corrida), no en el huso de Chile (29-nov, José: "la hora que me
  // estás dando no es la hora de Chile... tiene que ser horario Chile, no
  // horario Brasil").
  const fechaVence = opts.venceEn
    ? new Date(opts.venceEn).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" })
    : null;
  const datos: [string, string][] = [
    ["Producto", opts.producto],
    ...(opts.descripcion ? [["Descripción", opts.descripcion] as [string, string]] : []),
    ...(opts.cantidad ? [["Cantidad", String(opts.cantidad)] as [string, string]] : []),
    ...(opts.monto ? [["Total", clp(opts.monto)] as [string, string]] : []),
  ];
  const whatsappNumero = opts.contactoTelefono ? telefonoWa(opts.contactoTelefono) : "";
  const titulo =
    opts.estado === "Reservada"
      ? `Pago validado — ${opts.producto}`
      : opts.estado === "Entregada"
        ? `Compra entregada — ${opts.producto}`
        : opts.estado === "Anulada"
          ? `Tu compra fue anulada — ${opts.producto}`
          : opts.vencida
            ? `Tu reserva se anuló — ${opts.producto}`
            : `Sobre tu compra de ${opts.producto}`;
  const parrafos =
    opts.estado === "Reservada"
      ? [
          `¡Hola ${opts.nombre}! Validamos tu pago de "${opts.producto}" y quedó reservado a tu nombre.`,
          ...(opts.nota ? [opts.nota] : []),
          ...(fechaVence ? [`Tienes hasta el ${fechaVence} (7 días) para retirarlo. Si no lo retiras antes, la reserva se anula automáticamente.`] : []),
        ]
      : opts.estado === "Entregada"
        ? [`¡Hola ${opts.nombre}! Quedó registrado que retiraste "${opts.producto}". Gracias por tu compra.`]
        : opts.estado === "Anulada"
          ? [
              `¡Hola ${opts.nombre}! Tu compra de "${opts.producto}", que ya figuraba como entregada, fue anulada.`,
              ...(opts.nota ? [opts.nota] : ["Si tienes dudas, habla con el encargado de Merch."]),
            ]
          : opts.vencida
            ? [
                `¡Hola ${opts.nombre}! Tu reserva de "${opts.producto}" tenía 7 días de vigencia y no alcanzó a retirarse, así que quedó anulada automáticamente.`,
                "Si todavía te interesa, puedes volver a solicitarlo.",
              ]
            : [
                `¡Hola ${opts.nombre}! No pudimos validar tu solicitud de compra de "${opts.producto}".`,
                ...(opts.nota ? [opts.nota] : ["Si crees que es un error, habla con el encargado de Merch."]),
              ];
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: titulo,
    html: layout({
      etiqueta: "MERCH",
      titulo,
      parrafos,
      datos,
      ...(whatsappNumero && opts.contactoNombre
        ? { botonTexto: `Escribir por WhatsApp a ${opts.contactoNombre}`, botonUrl: `https://wa.me/${whatsappNumero}` }
        : {}),
    }),
  });
}

/** Igual que avisarResultadoSolicitudMerch pero para un pedido de varios
 * productos a la vez (carrito): un solo correo con el detalle completo y el
 * total, en vez de uno por producto (29-nov, José: "es un solo pago que
 * está haciendo, porque viene agrupado en una sola compra"). */
export async function avisarResultadoPedidoMerch(opts: {
  correo: string;
  nombre: string;
  items: { producto: string; cantidad: number; varianteLabel?: string | null }[];
  total?: number | null;
  estado: "Reservada" | "Entregada" | "Rechazada" | "Anulada";
  nota?: string | null;
  venceEn?: string | null;
  vencida?: boolean;
  contactoNombre?: string | null;
  contactoTelefono?: string | null;
}) {
  const fechaVence = opts.venceEn
    ? new Date(opts.venceEn).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" })
    : null;
  const descripcionPedido = `${opts.items.length} producto${opts.items.length === 1 ? "" : "s"}`;
  const datos: [string, string][] = [
    ...opts.items.map((it): [string, string] => [
      it.varianteLabel ? `${it.producto} (${it.varianteLabel})` : it.producto,
      `× ${it.cantidad}`,
    ]),
    ...(opts.total ? [["Total", clp(opts.total)] as [string, string]] : []),
  ];
  const whatsappNumero = opts.contactoTelefono ? telefonoWa(opts.contactoTelefono) : "";
  const titulo =
    opts.estado === "Reservada"
      ? `Pago validado — ${descripcionPedido}`
      : opts.estado === "Entregada"
        ? `Pedido entregado — ${descripcionPedido}`
        : opts.estado === "Anulada"
          ? `Tu pedido fue anulado — ${descripcionPedido}`
          : opts.vencida
            ? `Tu reserva se anuló — ${descripcionPedido}`
            : `Sobre tu pedido de ${descripcionPedido}`;
  const parrafos =
    opts.estado === "Reservada"
      ? [
          `¡Hola ${opts.nombre}! Validamos tu pago y tu pedido quedó reservado a tu nombre.`,
          ...(opts.nota ? [opts.nota] : []),
          ...(fechaVence ? [`Tienes hasta el ${fechaVence} (7 días) para retirarlo. Si no lo retiras antes, la reserva se anula automáticamente.`] : []),
        ]
      : opts.estado === "Entregada"
        ? [`¡Hola ${opts.nombre}! Quedó registrado que retiraste tu pedido. Gracias por tu compra.`]
        : opts.estado === "Anulada"
          ? [
              `¡Hola ${opts.nombre}! Tu pedido, que ya figuraba como entregado, fue anulado.`,
              ...(opts.nota ? [opts.nota] : ["Si tienes dudas, habla con el encargado de Merch."]),
            ]
          : opts.vencida
            ? [
                `¡Hola ${opts.nombre}! Tu reserva tenía 7 días de vigencia y no alcanzó a retirarse, así que quedó anulada automáticamente.`,
                "Si todavía te interesa, puedes volver a solicitarlo.",
              ]
            : [
                `¡Hola ${opts.nombre}! No pudimos validar tu pedido.`,
                ...(opts.nota ? [opts.nota] : ["Si crees que es un error, habla con el encargado de Merch."]),
              ];
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: titulo,
    html: layout({
      etiqueta: "MERCH",
      titulo,
      parrafos,
      datos,
      ...(whatsappNumero && opts.contactoNombre
        ? { botonTexto: `Escribir por WhatsApp a ${opts.contactoNombre}`, botonUrl: `https://wa.me/${whatsappNumero}` }
        : {}),
    }),
  });
}

/** Hora de cada encuentro para el correo de "ficha publicada" — José, 28-dic
 * (voz, confirmado dos veces): Domingo AM 9am, Domingo PM 4pm, Jueves 6pm.
 * Vive solo acá (no toca SERVICIO_DE_ENCUENTRO/horarioDeServicio, que siguen
 * con el horario de siempre en el resto de la app) hasta que confirme si es
 * un cambio real de horario o solo el texto del correo. */
const HORA_ENCUENTRO: Record<string, string> = {
  "Jueves PM": "6:00 pm",
  "Domingo AM": "9:00 am",
  "Domingo PM": "4:00 pm",
};

function fechaLargaEmail(fechaISO: string): string {
  const [y, m, d] = fechaISO.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-CL", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
}

/** Avisa a cada persona con un puesto asignado en la ficha que José acaba
 * de publicar (cerrar) que ya quedó lista — pedido de voz de José, 28-dic:
 * "cuando yo le dé publicar, automáticamente a todas las personas que estén
 * en la ficha le llegue un correo... gracias por disponer tu tiempo, nos
 * vemos en nuestro servicio, la fecha que corresponde". */
export async function enviarFichaPublicada(opts: {
  correo: string;
  nombre: string;
  encuentro: string;
  fecha: string;
  area?: string | null;
  puesto?: string | null;
}) {
  const hora = HORA_ENCUENTRO[opts.encuentro];
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: "Tu ficha de servicio ya está lista — armglobal",
    html: layout({
      etiqueta: "FICHA DE SERVICIO",
      titulo: `¡Gracias, ${opts.nombre}!`,
      parrafos: [
        "Gracias por disponer tu tiempo para servir al Señor.",
        `Nos vemos en nuestro servicio del ${fechaLargaEmail(opts.fecha)}${hora ? `, a las ${hora}` : ""}.`,
      ],
      datos: [
        ["Encuentro", opts.encuentro],
        // José, 29-dic (voz): el correo debe decir en qué área sirve ese
        // encuentro, no solo el puesto (Kids/Tweens no tienen puesto).
        ...(opts.area ? ([["Área", opts.area]] as [string, string][]) : []),
        ...(opts.puesto ? ([["Tu puesto", opts.puesto]] as [string, string][]) : []),
      ],
    }),
  });
}

/** Confirma a quien respondió la encuesta pública de disponibilidad
 * (/disponibilidad) que su respuesta quedó registrada — pedido de voz de
 * José Miguel (28-dic): "que le llegue una notificación al correo... gracias
 * por disponer tu tiempo para servir al Señor, la fecha que corresponde".
 * `fechas` son las etiquetas ya armadas de los encuentros que marcó
 * (encuentrosSemana) — vacío cuando marcó "Sin Disponibilidad", caso en que
 * se manda un agradecimiento sin fechas. */
/**
 * 29-dic, José (voz): el correo debe decir lo mismo que la pantalla de
 * "listo" de la encuesta ("¡Gracias, {nombre}!" / "Tu disponibilidad
 * quedó registrada.") seguido de los días elegidos. Si marcó "Sin
 * Disponibilidad" igual le llega correo, pero con un mensaje distinto y
 * cercano en vez de la lista de fechas.
 */
export async function enviarConfirmacionDisponibilidad(opts: {
  correo: string;
  nombre: string;
  fechas: string[];
}) {
  const esFechas = opts.fechas.length > 0;
  return enviar({
    from: FROM,
    to: opts.correo,
    subject: "Gracias por tu disponibilidad — armglobal",
    html: layout({
      etiqueta: "DISPONIBILIDAD DE SERVICIO",
      titulo: `¡Gracias, ${opts.nombre}!`,
      parrafos: esFechas
        ? ["Tu disponibilidad quedó registrada."]
        : [
            "Gracias por responder la encuesta.",
            "Esta semana vemos que no tienes disponibilidad.",
            "¡Qué lindo sería verte sirviendo en nuestros encuentros!",
          ],
      datos: esFechas ? opts.fechas.map((f, i): [string, string] => [opts.fechas.length > 1 ? `Encuentro ${i + 1}` : "Encuentro", f]) : undefined,
    }),
  });
}

/** Reemplaza cumpleEnviar_ (la parte de envío masivo): manda el saludo de
 * cumpleaños a toda la congregación en tandas de 50 por BCC (mismo límite
 * que usaba MailApp.sendEmail en Code.gs). Devuelve cuántos destinatarios
 * recibieron el correo (las tandas que fallan no bloquean a las demás). */
export async function enviarCumpleanos(destinatarios: string[], asunto: string, html: string, text: string): Promise<number> {
  const TANDA = 50;
  let enviados = 0;
  for (let i = 0; i < destinatarios.length; i += TANDA) {
    const tanda = destinatarios.slice(i, i + TANDA);
    try {
      await enviar({ from: FROM, to: FROM, bcc: tanda, subject: asunto, html, text });
      enviados += tanda.length;
    } catch {
      // una tanda que falla no debe perder las demás
    }
  }
  return enviados;
}
