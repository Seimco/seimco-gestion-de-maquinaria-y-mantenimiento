import { addPageFooters, createReportDoc, drawSeimcoLogo } from './pdfGenerator.ts';
import { showPdfPreview } from './pdfPreview.ts';
import { CompanySettings, formatDateDisplay } from '../types.ts';

type Block =
  | { h: string }
  | { p: string }
  | { list: string[] }
  | { steps: string[] }
  | { tip: string };

/** Content of the user manual for the Manager profile (Spanish, non-technical). */
const MANAGER_MANUAL: Block[] = [
  { h: '1. Tu perfil Manager' },
  {
    p: 'Como Manager administras el día a día de SEIMCO: equipos, intervenciones, mantenciones, clientes, usuarios y los datos de la empresa que aparecen en los informes.',
  },
  {
    list: [
      'Admin: control total del sistema.',
      'Manager (tú): todo lo anterior, excepto crear, modificar o eliminar usuarios Admin.',
      'Team: registra y consulta equipos, clientes e intervenciones. No ve "Usuarios" ni puede cambiar los datos de la empresa. Puede quedar limitado a los clientes que tú le asignes.',
      'Cliente: persona de una empresa cliente. Solo consulta los equipos, intervenciones, mantenciones e informes de su propia empresa y descarga los informes en PDF. No puede crear, editar ni eliminar nada.',
    ],
  },

  { h: '2. Ingresar al sistema' },
  {
    steps: [
      'Abre la página de SEIMCO e ingresa tu correo y tu contraseña.',
      'La primera vez usarás la clave temporal que te entregaron: el sistema te pedirá crear tu propia contraseña (mínimo 6 caracteres).',
      'Para cambiarla después: menú > Mi Perfil > "Cambiar contraseña".',
    ],
  },
  { tip: 'En el celular, desliza la pantalla hacia abajo para actualizar la información.' },

  { h: '3. Menú principal' },
  {
    list: [
      'Equipos y Flota: base de datos general de equipos.',
      'Intervenciones: registro de trabajos y mantenciones realizadas.',
      'Mantenciones: estado de la pauta preventiva de cada equipo.',
      'Clientes: empresas propietarias de los equipos.',
      'Usuarios: personas con acceso al sistema.',
      'Mi Perfil (tu nombre, abajo a la izquierda): datos de la empresa y tus datos como responsable técnico.',
    ],
  },

  { h: '4. Equipos y Flota' },
  {
    steps: [
      'Para crear un equipo presiona "Nuevo equipo", completa cliente, código interno, nombre, categoría, marca y modelo, agrega una foto y guarda.',
      'Usa el buscador y los filtros CLIENTES, ESTADO y CATEGORÍA (Grúa horquilla, Camión, Camioneta, Semirremolque, Grupo electrógeno) para encontrar equipos rápidamente.',
      'Toca cualquier fila de la tabla para abrir la ficha del equipo.',
      'En el botón de tres puntos (...) de cada fila encontrarás: Registrar intervención, Código QR y etiqueta, Editar equipo y Eliminar equipo.',
    ],
  },
  {
    p: 'Dentro de la ficha verás la foto, los datos, el estado y la pauta de mantención, además de los botones "Registrar intervención", "Código QR" y "Pauta mantención", y el historial con su botón "Informe" para descargarlo.',
  },
  {
    p: 'Categorías: en el formulario del equipo, el enlace "Administrar categorías" (solo Admin y Manager) permite agregar una categoría nueva, indicando su grupo (Vehículos, Grúas o Grupos electrógenos) y si usa horómetro, cambiar el grupo o el horómetro de una existente, o eliminar una que ningún equipo use. En la sección GRUPOS del mismo panel puedes crear, renombrar o eliminar grupos (un grupo solo se elimina si ninguna categoría pertenece a él). Los equipos sin horómetro, como los semirremolques, muestran N/A en horómetro y horas restantes.',
  },
  { tip: 'La etiqueta QR se pega en el equipo: al escanearla cualquiera ve su ficha pública e historial.' },

  { h: '5. Intervenciones' },
  {
    steps: [
      'Presiona "Registrar intervención", elige el equipo, la fecha, el folio, el horómetro y el tipo de trabajo.',
      'Describe el trabajo, los repuestos, las pruebas y el resultado final, y adjunta fotografías si las tienes.',
      'Al guardar, el estado del equipo y su pauta preventiva se actualizan automáticamente.',
    ],
  },
  {
    p: 'Usa el buscador y los filtros CLIENTES, EQUIPO, CATEGORÍA (Vehículos, Grúas, Grupos electrógenos), ESTADO y TIPO para encontrar un trabajo; se pueden combinar, por ejemplo las grúas de un cliente que estén fuera de servicio. Toca una intervención para abrir el equipo. Con el botón de tres puntos (...) puedes abrir el "Informe", editar o eliminar la intervención.',
  },

  { h: '6. Mantenciones' },
  {
    list: [
      'Mantenimiento vigente: todavía falta para la próxima mantención.',
      'Mantenimiento próximo: el equipo está cerca del horómetro de la próxima mantención.',
      'Mantenimiento vencido: ya pasó el horómetro programado; agenda la mantención.',
    ],
  },
  {
    p: 'Los equipos aparecen ordenados por urgencia, con los vencidos primero. La tabla muestra el horómetro actual, el estado operativo y las horas restantes para la próxima mantención (próximo horómetro − horómetro actual). Los filtros EQUIPO, CATEGORÍA, ESTADO y MANTENIMIENTO se pueden combinar; si tienes acceso a varios clientes, también aparece el filtro CLIENTES.',
  },
  { p: 'Para ajustar el intervalo o la próxima mantención usa el botón "Mantención" de cada fila, o "Pauta mantención" en la ficha del equipo.' },

  { h: '7. Clientes e informe por cliente' },
  {
    steps: [
      'En Clientes presiona "Nuevo cliente" para agregar una empresa.',
      'Toca la tarjeta del cliente para ver sus datos y todos sus equipos. "Volver a clientes" te regresa al listado.',
      'Presiona "Informe", elige una CATEGORÍA si quieres (Todas, Vehículos, Grúas o Grupos electrógenos), marca los equipos que quieres incluir (o "Seleccionar todos") y luego "Ver informe".',
      'Revisa la vista previa y presiona "Descargar".',
    ],
  },
  {
    p: 'El informe incluye los datos del cliente, un resumen de los equipos (código, equipo, horómetro, estado operativo en color, horas restantes e intervenciones) y, por cada equipo, su ficha, plan de mantención e historial de intervenciones.',
  },

  { h: '8. Usuarios' },
  {
    steps: [
      'En "Agregar nuevo usuario" escribe nombre completo, correo y una clave temporal (mínimo 4 caracteres) y elige el perfil.',
      'Si eliges Team, indica qué clientes puede ver: "Todos los clientes" o "Solo los que yo elija" marcando cada cliente.',
      'Si eliges Cliente, selecciona en "Empresa que puede ver" la empresa a la que pertenece la persona. Solo verá esa empresa.',
      'Entrega el correo y la clave temporal a la persona: en su primer ingreso deberá crear su propia contraseña.',
    ],
  },
  {
    p: 'Para modificar a alguien, toca su nombre en la lista. Podrás cambiar nombre, correo, cargo, teléfono, perfil, estado (activo o desactivado) y los clientes asignados, además de "Cambiar clave" o "Eliminar usuario".',
  },
  {
    tip: 'Si alguien deja de trabajar con ustedes, desactívalo en vez de eliminarlo: no podrá ingresar y su historial queda intacto.',
  },

  { h: '9. Mi Perfil' },
  {
    list: [
      'Empresa Administradora: marca comercial, razón social y giro. Solo Admin y Manager pueden modificarlos; aparecen en etiquetas QR e informes.',
      'Responsable Técnico: tu nombre, cargo, teléfono y correo. Aparecen como responsable en los PDF que generes. Mantenlos al día.',
      '"Manual de uso": abre este documento cuando lo necesites.',
    ],
  },

  { h: '10. Informes' },
  {
    p: 'Todos los informes se abren con el botón "Informe" y se muestran primero en una vista previa. Al presionar "Descargar" eliges el formato: PDF (listo para enviar o imprimir) o Word (editable). El PDF lleva el logo de SEIMCO en el encabezado y el número de página al pie.',
  },
  { tip: 'Los usuarios con perfil Cliente solo pueden descargar los informes en PDF.' },

  { h: '11. Buenas prácticas de seguridad' },
  {
    list: [
      'No compartas tu contraseña; cada persona debe tener su propio usuario.',
      'Asigna el perfil más bajo que la persona necesite (normalmente Team).',
      'Revisa la lista de usuarios de vez en cuando y desactiva los accesos que ya no se usen.',
      'Cierra sesión ("Cerrar sesión") si usas un computador compartido.',
    ],
  },
];

/** Content of the user manual for the Cliente profile (Spanish, non-technical). */
const CLIENT_MANUAL: Block[] = [
  { h: '1. Tu perfil Cliente' },
  {
    p: 'Con el perfil Cliente puedes consultar en línea la información de los equipos de tu empresa que SEIMCO atiende: su ficha técnica, el historial de intervenciones, el estado de la mantención preventiva y los informes de servicio.',
  },
  {
    list: [
      'Solo ves los equipos y registros de tu propia empresa.',
      'Es un acceso de consulta: no puedes crear, editar ni eliminar información.',
      'Si ves un dato que no corresponde o necesitas un servicio, contacta a SEIMCO.',
    ],
  },

  { h: '2. Ingresar al sistema' },
  {
    steps: [
      'Abre la página de SEIMCO e ingresa tu correo y tu contraseña.',
      'La primera vez usarás la clave temporal que te entregó SEIMCO: el sistema te pedirá crear tu propia contraseña (mínimo 6 caracteres).',
      'Para cambiarla después: menú > Mi Perfil > "Cambiar contraseña".',
    ],
  },
  { tip: 'En el celular, desliza la pantalla hacia abajo para actualizar la información.' },

  { h: '3. Menú principal' },
  {
    list: [
      'Equipos y Flota: todos los equipos de tu empresa.',
      'Intervenciones: trabajos y mantenciones realizados por SEIMCO.',
      'Mantenciones: estado de la pauta preventiva de cada equipo.',
      'Mi Empresa: los datos de tu empresa, sus equipos y el informe completo de tu flota.',
      'Mi Perfil (tu nombre, abajo a la izquierda): tus datos, tu contraseña y este manual.',
    ],
  },

  { h: '4. Equipos y Flota' },
  {
    steps: [
      'Usa el buscador y los filtros ESTADO y CATEGORÍA para encontrar un equipo.',
      'Toca cualquier fila para abrir la ficha del equipo.',
    ],
  },
  {
    p: 'En la ficha verás la foto, la marca, el modelo, el número de serie, el horómetro, el estado operativo, el plan de mantención y el historial de intervenciones. El botón "Código QR" muestra la etiqueta del equipo.',
  },
  { tip: 'La etiqueta QR pegada en el equipo permite ver su ficha pública e historial escaneándola con el celular, sin ingresar al sistema.' },

  { h: '5. Intervenciones' },
  {
    p: 'Aquí aparece cada trabajo realizado por SEIMCO en tus equipos, con fecha, folio, horómetro, tipo de trabajo y resultado. Usa el buscador y los filtros EQUIPO, CATEGORÍA, ESTADO y TIPO, que se pueden combinar, para encontrar un trabajo.',
  },
  {
    p: 'Toca una intervención para abrir el equipo. Con el botón de tres puntos (...) abres el "Informe" de servicio de ese trabajo.',
  },

  { h: '6. Mantenciones' },
  {
    list: [
      'Mantenimiento vigente: todavía falta para la próxima mantención.',
      'Mantenimiento próximo: el equipo está cerca del horómetro de la próxima mantención.',
      'Mantenimiento vencido: ya pasó el horómetro programado.',
    ],
  },
  {
    p: 'Los equipos aparecen ordenados por urgencia, con los vencidos primero, con su estado operativo y las horas restantes para la próxima mantención. Los filtros EQUIPO, CATEGORÍA, ESTADO y MANTENIMIENTO se pueden combinar.',
  },
  { tip: 'Si un equipo aparece con mantención próxima o vencida, coordina la visita con SEIMCO.' },

  { h: '7. Informes' },
  {
    steps: [
      'Presiona el botón "Informe" en la ficha del equipo (historial completo) o en una intervención (informe de servicio).',
      'Revisa la vista previa y presiona "Descargar" para guardar el PDF.',
      'Para un informe de toda tu flota: Mi Empresa > "Informe", marca los equipos (o "Seleccionar todos") y luego "Ver informe".',
    ],
  },
  {
    p: 'Los informes se descargan en PDF, listos para guardar, enviar o imprimir. Llevan el logo de SEIMCO y el número de página al pie.',
  },

  { h: '8. Mi Perfil' },
  {
    list: [
      'Mis Datos: revisa y actualiza tu nombre y el correo con el que ingresas.',
      '"Cambiar contraseña": crea una nueva cuando lo necesites.',
      '"Manual de uso": abre este documento cuando lo necesites.',
    ],
  },

  { h: '9. Buenas prácticas de seguridad' },
  {
    list: [
      'No compartas tu contraseña; si otra persona de tu empresa necesita acceso, pide a SEIMCO un usuario para ella.',
      'Cierra sesión ("Cerrar sesión") si usas un computador compartido.',
      'Si crees que alguien conoce tu contraseña, cámbiala de inmediato desde Mi Perfil.',
    ],
  },
];

export function buildManagerManualPdfDoc(company?: CompanySettings | null) {
  return buildManualPdfDoc(MANAGER_MANUAL, 'Perfil Manager', 'Manual Manager', company);
}

export function buildClientManualPdfDoc(company?: CompanySettings | null) {
  return buildManualPdfDoc(CLIENT_MANUAL, 'Perfil Cliente', 'Manual Cliente', company);
}

function buildManualPdfDoc(manual: Block[], profileLabel: string, footerLabel: string, company?: CompanySettings | null) {
  const doc = createReportDoc(company?.companyName);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const width = pageWidth - margin * 2;
  const companyName = company?.companyName || 'SEIMCO';
  const legalName = company?.legalName || 'SEIMCO ENGINEER GROUP SPA';
  const todayStr = formatDateDisplay(new Date().toISOString().slice(0, 10));

  // Cover header
  drawSeimcoLogo(doc, margin, 14, companyName);
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('Manual de uso', margin, 44);
  doc.setFontSize(12);
  doc.setTextColor(185, 28, 28);
  doc.text(profileLabel, margin, 51);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  doc.text(`${legalName} · Gestión de maquinaria y mantenimiento · ${todayStr}`, margin, 57);
  doc.setDrawColor(185, 28, 28);
  doc.setLineWidth(0.8);
  doc.line(margin, 61, pageWidth - margin, 61);

  let y = 70;
  const ensure = (needed: number) => {
    if (y + needed > pageHeight - 24) {
      doc.addPage();
      y = 20;
    }
  };
  const write = (text: string, indent: number, size: number, style: 'normal' | 'bold' | 'italic', color: [number, number, number]) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, width - indent) as string[];
    const lh = size * 0.45;
    ensure(lines.length * lh);
    doc.text(lines, margin + indent, y);
    y += lines.length * lh;
  };

  for (const block of manual) {
    if ('h' in block) {
      y += 3;
      ensure(18);
      doc.setFillColor(244, 244, 245);
      doc.rect(margin, y - 5, width, 8, 'F');
      doc.setFillColor(185, 28, 28);
      doc.rect(margin, y - 5, 1.2, 8, 'F');
      write(block.h, 4, 11.5, 'bold', [24, 24, 27]);
      y += 4;
    } else if ('p' in block) {
      write(block.p, 0, 10, 'normal', [39, 39, 42]);
      y += 3;
    } else if ('list' in block) {
      for (const item of block.list) {
        ensure(6);
        doc.setFillColor(185, 28, 28);
        doc.circle(margin + 1.5, y - 1.2, 0.8, 'F');
        write(item, 5, 10, 'normal', [39, 39, 42]);
        y += 1.5;
      }
      y += 2;
    } else if ('steps' in block) {
      block.steps.forEach((item, i) => {
        ensure(6);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(185, 28, 28);
        doc.text(`${i + 1}.`, margin, y);
        write(item, 6, 10, 'normal', [39, 39, 42]);
        y += 1.5;
      });
      y += 2;
    } else {
      const lines = doc.splitTextToSize(`Consejo: ${block.tip}`, width - 8) as string[];
      const h = lines.length * 4.5 + 5;
      ensure(h + 2);
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(254, 202, 202);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y - 4, width, h, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9.5);
      doc.setTextColor(127, 29, 29);
      doc.text(lines, margin + 4, y + 0.5);
      y += h + 2;
    }
  }

  addPageFooters(doc, legalName, todayStr, footerLabel);
  return doc;
}

export function openManagerManual(company?: CompanySettings | null) {
  showPdfPreview({
    title: 'Manual de uso · Perfil Manager',
    filename: 'Manual-SEIMCO-Manager.pdf',
    doc: buildManagerManualPdfDoc(company),
  });
}

export function openClientManual(company?: CompanySettings | null) {
  showPdfPreview({
    title: 'Manual de uso · Perfil Cliente',
    filename: 'Manual-SEIMCO-Cliente.pdf',
    doc: buildClientManualPdfDoc(company),
  });
}
